import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';

type ModelEnvironment = Record<string, string | undefined>;

export function modelMiddleware(env: ModelEnvironment): (
  request: IncomingMessage, response: ServerResponse, next: () => void,
) => void;

export function createModelPlugin(env: ModelEnvironment): Plugin;
