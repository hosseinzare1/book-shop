import { signIn } from '@/server/bff/sign-in';

export function POST(request: Request): Promise<Response> {
  return signIn(request, 'register');
}
