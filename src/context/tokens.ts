import { createToken, InjectionToken } from '@lukman-ss/moke-core';
import { MokeRequest } from '../request.js';
import { MokeResponse } from '../response.js';

export const MOKE_REQUEST: InjectionToken<MokeRequest> = createToken('MOKE_REQUEST');
export const MOKE_RESPONSE: InjectionToken<MokeResponse> = createToken('MOKE_RESPONSE');
