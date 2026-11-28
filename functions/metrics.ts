import { wrap } from '../server/vercel';
import { metrics } from '../server/handlers';
export default wrap(metrics as any, 'GET');
