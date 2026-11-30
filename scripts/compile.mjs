import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import solc from 'solc';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function compile(includeTests = false) {
  const sources = {};
  for (const dir of includeTests ? ['contracts','tests'] : ['contracts']) {
    for (const file of fs.readdirSync(path.join(root,dir)).filter(x=>x.endsWith('.sol')).sort()) {
      sources[`${dir}/${file}`] = {content:fs.readFileSync(path.join(root,dir,file),'utf8')};
    }
  }
  const input = {language:'Solidity',sources,settings:{optimizer:{enabled:true,runs:200},evmVersion:'shanghai',
    outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object','metadata'],'':['ast']}}}};
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = (output.errors??[]).filter(e=>e.severity==='error');
  if (errors.length) throw new Error(errors.map(e=>e.formattedMessage).join('\n'));
  const artifacts = Object.assign({},...Object.values(output.contracts));
  for (const [name,a] of Object.entries(artifacts)) {
    if (a.evm.deployedBytecode.object.length/2>24576) throw new Error(`${name}: code too large`);
  }
  return {input,output,artifacts};
}
export function writeArtifacts() {
  const result = compile();
  fs.mkdirSync(path.join(root,'artifacts'),{recursive:true});
  for (const [name,a] of Object.entries(result.artifacts)) {
    fs.writeFileSync(path.join(root,'artifacts',`${name}.json`),JSON.stringify(a,null,2));
    console.log(`${name}: runtime ${a.evm.deployedBytecode.object.length/2} bytes`);
  }
  fs.writeFileSync(path.join(root,'deployment','standard-input.json'),JSON.stringify(result.input,null,2));
  console.log(`Solidity ${solc.version()}, optimizer 200, EVM Shanghai`);
  return result;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) writeArtifacts();
