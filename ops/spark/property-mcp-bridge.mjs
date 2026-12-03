// Local assistant adapter. The separate property credential is loaded by Node's
// --env-file option from owner-only secret storage, never from the repository.
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {Server} from '@modelcontextprotocol/sdk/server/index.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {CallToolRequestSchema,ListToolsRequestSchema} from '@modelcontextprotocol/sdk/types.js';
const credential=process.env.PROPERTY_AGENT_ACCESS_TOKEN;
if(!credential||credential.length<32)throw new Error('Property connection credential is not configured');
const allowed=new Set(['search_properties','get_property','compare_property']);
const remote=new Client({name:'tolley-spark-property-connection',version:'1.0.0'});
await remote.connect(new StreamableHTTPClientTransport(new URL('https://www.tolley.io/api/property-mcp'),{requestInit:{headers:{Authorization:`Bearer ${credential}`}}}));
const server=new Server({name:'T-Agent Property Facts',version:'1.0.0'},{capabilities:{tools:{}}});
server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:(await remote.listTools()).tools.filter(t=>allowed.has(t.name))}));
server.setRequestHandler(CallToolRequestSchema,async request=>{
  if(!allowed.has(request.params.name))throw new Error('Unknown property tool');
  return remote.callTool(request.params);
});
await server.connect(new StdioServerTransport());
const close=async()=>{await remote.close();await server.close();process.exit(0);};
process.on('SIGINT',close);process.on('SIGTERM',close);
