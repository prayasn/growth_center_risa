import { wrap } from '../server/vercel';
import { status } from '../server/handlers';
import { copilotPing } from '../server/chatHandler';
export default wrap((q: any) => (q?.copilot ? copilotPing(q.copilot === 'all') : status()), 'GET');
