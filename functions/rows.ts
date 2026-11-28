import { wrap } from '../server/vercel';
import { rows } from '../server/handlers';
export default wrap(rows as any, 'GET');
