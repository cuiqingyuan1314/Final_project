import fs from 'node:fs';
import path from 'node:path';
import {fixture} from '../tests/helpers.mjs';
import {root} from './compile.mjs';
import {demonstrate} from './demo-flow.mjs';
const f=await fixture();
try {
  const deployment=await f.escrow.deploymentTransaction().wait();
  const result={network:'Ganache local',chainId:1337,contract:f.escrow.target,deployer:f.addresses[0],deploymentTransaction:deployment.hash,
    deploymentBlock:deployment.blockNumber,deploymentGas:deployment.gasUsed.toString(),executedAt:new Date().toISOString(),transactions:[]};
  result.summary=await demonstrate(f.escrow,f.provider,f.accounts.slice(0,3),async tx=>{result.transactions.push(tx);console.log(`${tx.step}: ${tx.hash} (${tx.gasUsed} gas)`);});
  await f.invariant();
  fs.writeFileSync(path.join(root,'deployment','local-demo.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result.summary,null,2));
}finally{await f.close();}
