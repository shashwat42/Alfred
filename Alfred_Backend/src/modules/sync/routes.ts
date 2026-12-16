import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../../middleware/auth.middleware.ts';
import { workspaceSchema } from '../../workspace/schema.ts';
import { emptyWorkspace } from '../../workspace/data.ts';
import { isValidCalendarDate } from '../../utils/dateUtils.ts';
import { syncWorkspace } from './service.ts';
const router=Router();router.use(authMiddleware);
const operation=z.object({id:z.uuid(),kind:z.enum(['tasks','notes','schedule']),recordId:z.string().regex(/^[a-f0-9]{24}$/),type:z.enum(['put','delete']),baseVersion:z.number().int().nonnegative(),create:z.boolean().optional(),record:z.record(z.string(),z.unknown()).optional(),sent:z.boolean().optional()}).strict();
const input=z.object({operations:z.array(operation).max(100),cursor:z.number().int().nonnegative(),window:z.object({from:z.string().refine(isValidCalendarDate),to:z.string().refine(isValidCalendarDate)}).strict().refine(w=>w.from<=w.to)}).strict();
router.post('/',async(req,res)=>{
 const parsed=input.safeParse(req.body);if(!parsed.success){res.status(400).json({error:'Invalid synchronization request.'});return;}
 const data=parsed.data;
 for(const op of data.operations){
  if(op.type==='put' || op.record){
   const record=workspaceSchema.safeParse({...emptyWorkspace(),[op.kind]:[op.record]});
   if(!record.success || op.record?._id!==op.recordId){res.status(400).json({error:'Invalid workspace change.'});return;}
  }
 }
 res.set('Cache-Control','no-store').json(await syncWorkspace(req.accountId!,data.operations as Parameters<typeof syncWorkspace>[1],data.cursor,data.window));
});
export default router;
