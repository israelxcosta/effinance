import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { loanInputSchema } from '@effinance/shared';
import { createLoan } from './service';

export const loanRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post('/', { schema: { body: loanInputSchema } }, async (req, reply) =>
    reply.code(201).send(await createLoan(req.db, req.workspaceId, req.body)),
  );
};
