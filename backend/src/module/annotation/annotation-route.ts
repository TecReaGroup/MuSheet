import type { FastifyInstance } from 'fastify';
import { annotationPageParamSchema, annotationPageRequestSchema, idParamSchema, MAX_POINTS_PER_PAGE } from '../../../../contract/api';
import { sessionAccountOf } from '../auth/auth-route';
import { visibleSpaceKeys } from '../space/space-key';
import { getAnnotationBook, saveAnnotationPage } from './annotation-repository';

// Full-precision points from older clients take up to ~60 bytes of JSON each; any page within the contract must fit.
const PAGE_BODY_LIMIT_BYTES = MAX_POINTS_PER_PAGE * 64 + 1024 * 1024;

export async function registerAnnotationRoutes(app: FastifyInstance) {
  app.get('/api/part/:id/annotation', async request => {
    const { id } = idParamSchema.parse(request.params);
    return getAnnotationBook(id, visibleSpaceKeys(sessionAccountOf(request)));
  });

  app.put('/api/part/:id/annotation/:page', { bodyLimit: PAGE_BODY_LIMIT_BYTES }, async (request, reply) => {
    const { id, page } = annotationPageParamSchema.parse(request.params);
    const { strokes, editedAt } = annotationPageRequestSchema.parse(request.body);
    await saveAnnotationPage(id, visibleSpaceKeys(sessionAccountOf(request)), page, strokes, new Date(editedAt));
    return reply.code(204).send();
  });
}
