/**
 * Every error leaves the API as { statusCode, error, message }.
 * 5xx details are logged, never sent to the client.
 */
import type { FastifyError } from 'fastify';
import fp from 'fastify-plugin';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { AppError, toErrorBody } from '../lib/errors.js';

export default fp(
  async (app) => {
    app.setErrorHandler((err: FastifyError | AppError | Error, request, reply) => {
      if (hasZodFastifySchemaValidationErrors(err)) {
        const context = (err as FastifyError).validationContext ?? 'request';
        const message = err.validation
          .slice(0, 5)
          .map((issue) => {
            const path = issue.instancePath.replace(/^\//, '').replace(/\//g, '.');
            return `${context}${path ? `.${path}` : ''}: ${issue.message}`;
          })
          .join('; ');
        return reply.status(400).send(toErrorBody(400, message));
      }

      const statusCode =
        err instanceof AppError
          ? err.statusCode
          : typeof (err as FastifyError).statusCode === 'number'
            ? (err as FastifyError).statusCode!
            : 500;

      if (statusCode >= 500) {
        request.log.error({ err, cause: err.cause }, 'request failed');
        return reply.status(statusCode).send(toErrorBody(statusCode, 'Something went wrong — please try again'));
      }

      if (statusCode === 401 || statusCode === 403) request.log.info({ reason: err.message }, 'access denied');
      return reply.status(statusCode).send(toErrorBody(statusCode, err.message));
    });

    app.setNotFoundHandler((request, reply) => {
      reply.status(404).send(toErrorBody(404, `Route ${request.method} ${request.url.split('?')[0]} not found`));
    });
  },
  { name: 'error-handler' },
);
