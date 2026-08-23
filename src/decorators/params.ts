import 'reflect-metadata';
import { HTTP_PARAMS_METADATA } from './controller.js';

export enum ParamType {
  REQ,
  RES,
  PARAM,
  QUERY,
  BODY,
  HEADER
}

export interface ParamMetadata {
  index: number;
  type: ParamType;
  data?: string;
}

function createParamDecorator(type: ParamType) {
  return (data?: string): ParameterDecorator => {
    return (target: Object, propertyKey: string | symbol | undefined, parameterIndex: number) => {
      if (!propertyKey) return;
      
      const params: Record<string, ParamMetadata[]> = Reflect.getOwnMetadata(HTTP_PARAMS_METADATA, target.constructor) || {};
      
      const methodParams = params[propertyKey.toString()] || [];
      methodParams.push({
        index: parameterIndex,
        type,
        data
      });

      params[propertyKey.toString()] = methodParams;
      Reflect.defineMetadata(HTTP_PARAMS_METADATA, params, target.constructor);
    };
  };
}

export const Req = createParamDecorator(ParamType.REQ);
export const Res = createParamDecorator(ParamType.RES);
export const Param = createParamDecorator(ParamType.PARAM);
export const Query = createParamDecorator(ParamType.QUERY);
export const Body = createParamDecorator(ParamType.BODY);
export const Header = createParamDecorator(ParamType.HEADER);
