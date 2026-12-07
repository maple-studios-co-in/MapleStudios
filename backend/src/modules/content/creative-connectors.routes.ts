import {figmaStatus,saveFigmaConfig,beginFigma,completeFigma,disconnectFigma,inspectFigmaFile} from './personal-figma.js';
import {Router} from 'express';
import {connectorStatus,saveConnectorConfig,beginCanva,completeCanva,disconnectCanva,readHandoffs,saveHandoff,createCanvaDesign,startCanvaExport,canvaExportStatus,canvaExportFormats,startCanvaReturn,canvaReturnStatus,applyCanvaReturn,inspectCanvaDesign,recentCanvaExport,startCanvaImport,recentCanvaImport,canvaImportStatus} from './creative-connectors.js';
export const creativeConnectorRoutes=Router();
creativeConnectorRoutes.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next();});
creativeConnectorRoutes.get('/studio/connectors',async(req,res)=>res.json(await connectorStatus(req)));
creativeConnectorRoutes.post('/studio/connectors/canva/authorize',async(req,res)=>res.json(await beginCanva(req)));
creativeConnectorRoutes.get('/projects/:projectId/connectors',async(req,res)=>res.json(await connectorStatus(req,String(req.params.projectId))));
creativeConnectorRoutes.put('/studio/connectors',async(req,res)=>res.json(await saveConnectorConfig(req,req.body)));
creativeConnectorRoutes.post('/projects/:projectId/connectors/canva/authorize',async(req,res)=>res.json(await beginCanva(req,String(req.params.projectId))));
creativeConnectorRoutes.post('/studio/connectors/canva/complete',async(req,res)=>res.json(await completeCanva(req,req.body)));
creativeConnectorRoutes.delete('/studio/connectors/canva',async(req,res)=>res.json(await disconnectCanva(req)));
creativeConnectorRoutes.get('/studio/connectors/figma',async(req,res)=>res.json(await figmaStatus(req)));
creativeConnectorRoutes.put('/studio/connectors/figma',async(req,res)=>res.json(await saveFigmaConfig(req,req.body)));
creativeConnectorRoutes.post('/studio/connectors/figma/authorize',async(req,res)=>res.json(await beginFigma(req)));
creativeConnectorRoutes.post('/studio/connectors/figma/complete',async(req,res)=>res.json(await completeFigma(req,req.body)));
creativeConnectorRoutes.delete('/studio/connectors/figma',async(req,res)=>res.json(await disconnectFigma(req)));
const item='/projects/:projectId/items/:itemId';
creativeConnectorRoutes.get(item+'/figma/file',async(req,res)=>res.json(await inspectFigmaFile(req,String(req.params.projectId),String(req.params.itemId))));
creativeConnectorRoutes.get(item+'/handoffs',async(req,res)=>res.json(await readHandoffs(req,String(req.params.projectId),String(req.params.itemId))));
creativeConnectorRoutes.put(item+'/handoffs',async(req,res)=>res.json(await saveHandoff(req,String(req.params.projectId),String(req.params.itemId),req.body)));
creativeConnectorRoutes.get(item+'/canva/design',async(req,res)=>res.json(await inspectCanvaDesign(req,String(req.params.projectId),String(req.params.itemId))));
// Read-only: the formats Canva offers for the linked design. It is the check an export already makes, reported.
creativeConnectorRoutes.get(item+'/canva/export-formats',async(req,res)=>res.json(await canvaExportFormats(req,String(req.params.projectId),String(req.params.itemId))));
creativeConnectorRoutes.get(item+'/canva/exports',async(req,res)=>res.json(await recentCanvaExport(req,String(req.params.projectId),String(req.params.itemId))));
creativeConnectorRoutes.post(item+'/canva/designs',async(req,res)=>res.json(await createCanvaDesign(req,String(req.params.projectId),String(req.params.itemId),req.body)));
creativeConnectorRoutes.post(item+'/canva/exports',async(req,res)=>res.json(await startCanvaExport(req,String(req.params.projectId),String(req.params.itemId),req.body)));
creativeConnectorRoutes.get(item+'/canva/exports/:jobId',async(req,res)=>res.json(await canvaExportStatus(req,String(req.params.projectId),String(req.params.itemId),String(req.params.jobId))));
creativeConnectorRoutes.get(item+'/canva/imports',async(req,res)=>res.json(await recentCanvaImport(req,String(req.params.projectId),String(req.params.itemId))));
creativeConnectorRoutes.post(item+'/canva/imports',async(req,res)=>res.json(await startCanvaImport(req,String(req.params.projectId),String(req.params.itemId),req.body)));
// POST, not GET: a finished import saves the item's design link.
creativeConnectorRoutes.post(item+'/canva/imports/:jobId',async(req,res)=>res.json(await canvaImportStatus(req,String(req.params.projectId),String(req.params.itemId),String(req.params.jobId))));
// Text edited in Canva, brought back to the saved deck. Answers 404 unless CANVA_EDITABLE_RETURN_ENABLED is set.
creativeConnectorRoutes.post(item+'/canva/returns',async(req,res)=>res.json(await startCanvaReturn(req,String(req.params.projectId),String(req.params.itemId),req.body)));
creativeConnectorRoutes.get(item+'/canva/returns/:jobId',async(req,res)=>res.json(await canvaReturnStatus(req,String(req.params.projectId),String(req.params.itemId),String(req.params.jobId))));
creativeConnectorRoutes.post(item+'/canva/returns/:jobId',async(req,res)=>res.json(await applyCanvaReturn(req,String(req.params.projectId),String(req.params.itemId),String(req.params.jobId),req.body)));
