import type { Session } from '@supabase/supabase-js';
import type { FastifyBaseLogger } from 'fastify';
import type { Env } from '../../config/env.js';
import { AppError, badRequest, conflict, forbidden, notFound, unauthorized } from '../../lib/errors.js';
import { toProfile, type ProfileDto } from '../../lib/mappers.js';
import type { ProfileRow } from '../../lib/rows.js';
import { unwrap, unwrapMaybe, type SupabaseFactory } from '../../lib/supabase.js';
import { AVATAR_TYPES, type LoginBody, type RegisterBody } from './auth.schemas.js';

export interface SessionDto {
  accessToken: string;
  refreshToken: string;
  /** Unix epoch seconds */
  expiresAt: number;
  tokenType: 'bearer';
  user: ProfileDto;
}

export interface RegisterResult {
  requiresEmailConfirmation: boolean;
  session: SessionDto | null;
  user: { id: string; email: string; fullName: string };
}

const AVATAR_BUCKET = 'avatars';

/** Magic numbers — never trust the client supplied Content-Type alone. */
function sniffImage(buffer: Buffer): keyof typeof AVATAR_TYPES | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'image/png';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP')
    return 'image/webp';
  return null;
}

export class AuthService {
  constructor(
    private readonly supabase: SupabaseFactory,
    private readonly env: Env,
    private readonly log: FastifyBaseLogger,
  ) {}

  async register(input: RegisterBody): Promise<RegisterResult> {
    const { data, error } = await this.supabase.anon().auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { full_name: input.fullName } },
    });

    if (error) {
      if (error.code === 'user_already_exists' || /already registered/i.test(error.message)) {
        throw conflict('An account with this email already exists');
      }
      if (error.code === 'weak_password') throw badRequest(error.message);
      if (error.code === 'email_address_invalid') throw badRequest('This email address cannot be used — please use a real mailbox');
      if (error.code === 'over_email_send_rate_limit') {
        throw new AppError(429, 'Too many confirmation emails were sent — please try again later');
      }
      if (error.status === 429) throw new AppError(429, 'Too many sign-up attempts — please try again later');
      this.log.error({ err: error }, 'sign-up failed');
      throw new AppError(502, 'Could not create the account — please try again');
    }
    if (!data.user) throw new AppError(502, 'Could not create the account — please try again');

    // With "confirm email" enabled Supabase returns a user without identities for existing addresses.
    if (data.user.identities && data.user.identities.length === 0) {
      throw conflict('An account with this email already exists');
    }

    return {
      requiresEmailConfirmation: !data.session,
      session: data.session ? await this.toSessionDto(data.session) : null,
      user: { id: data.user.id, email: input.email, fullName: input.fullName },
    };
  }

  async login(input: LoginBody): Promise<SessionDto> {
    const { data, error } = await this.supabase.anon().auth.signInWithPassword(input);
    if (error) {
      if (error.code === 'email_not_confirmed') throw forbidden('Please confirm your email address first');
      if (error.status === 429) throw new AppError(429, 'Too many login attempts — please try again later');
      throw unauthorized('Invalid email or password');
    }
    return this.toSessionDto(data.session);
  }

  async refresh(refreshToken: string): Promise<SessionDto> {
    const { data, error } = await this.supabase.anon().auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session) throw unauthorized('Session expired — please sign in again');
    return this.toSessionDto(data.session);
  }

  /** Always succeeds from the caller's point of view → no account enumeration. */
  async forgotPassword(email: string): Promise<void> {
    const { error } = await this.supabase.anon().auth.resetPasswordForEmail(email, {
      ...(this.env.PASSWORD_RESET_REDIRECT_URL ? { redirectTo: this.env.PASSWORD_RESET_REDIRECT_URL } : {}),
    });
    if (error?.status === 429) throw new AppError(429, 'Too many requests — please wait a minute and try again');
    if (error) this.log.warn({ err: error }, 'password reset email failed');
  }

  async logout(accessToken: string): Promise<void> {
    const { error } = await this.supabase.service.auth.admin.signOut(accessToken, 'local');
    if (error) this.log.warn({ err: error }, 'sign-out failed');
  }

  async getProfile(userId: string, accessToken: string): Promise<ProfileDto> {
    const row = unwrapMaybe<ProfileRow>(
      await this.supabase.forUser(accessToken).from('profiles').select('*').eq('id', userId).maybeSingle(),
    );
    if (!row) throw notFound('Profile not found');
    return toProfile(row);
  }

  async updateProfile(userId: string, fullName: string): Promise<ProfileDto> {
    const row = unwrap<ProfileRow>(
      await this.supabase.service.from('profiles').update({ full_name: fullName }).eq('id', userId).select('*').single(),
    );
    await this.supabase.service.auth.admin.updateUserById(userId, { user_metadata: { full_name: fullName } });
    return toProfile(row);
  }

  async uploadAvatar(userId: string, file: { buffer: Buffer; mimetype: string }): Promise<ProfileDto> {
    const detected = sniffImage(file.buffer);
    if (!detected || detected !== file.mimetype) {
      throw badRequest('The file content is not a valid JPEG, PNG or WebP image');
    }

    const storage = this.supabase.service.storage.from(AVATAR_BUCKET);
    const path = `${userId}/avatar-${Date.now()}.${AVATAR_TYPES[detected]}`;
    const { error: uploadError } = await storage.upload(path, file.buffer, {
      contentType: detected,
      cacheControl: '31536000',
      upsert: false,
    });
    if (uploadError) {
      this.log.error({ err: uploadError }, 'avatar upload failed');
      throw new AppError(502, 'Could not store the avatar — please try again');
    }

    const previous = unwrapMaybe<Pick<ProfileRow, 'avatar_url'>>(
      await this.supabase.service.from('profiles').select('avatar_url').eq('id', userId).maybeSingle(),
    );
    const publicUrl = storage.getPublicUrl(path).data.publicUrl;
    const row = unwrap<ProfileRow>(
      await this.supabase.service
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', userId)
        .select('*')
        .single(),
    );

    // best-effort clean-up of the previous file
    const marker = `/${AVATAR_BUCKET}/`;
    const oldPath = previous?.avatar_url?.split(marker)[1];
    if (oldPath && oldPath.startsWith(`${userId}/`)) await storage.remove([oldPath]);

    return toProfile(row);
  }

  private async toSessionDto(session: Session): Promise<SessionDto> {
    return {
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      expiresAt: session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in,
      tokenType: 'bearer',
      user: await this.getProfile(session.user.id, session.access_token),
    };
  }
}
