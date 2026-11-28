import { wrap } from '../server/vercel';
import { mutate } from '../server/handlers';
export default wrap(mutate as any, 'POST');
