import createClient from 'openapi-fetch'

import type { paths } from './schema'

// The one API client. Types come from the server's OpenAPI document
// (`task gen`); never hand-write API types.
export const api = createClient<paths>({ baseUrl: '/' })
