import fs from 'node:fs';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {root,compile} from './compile.mjs';
const key=process.env.ETHERSCAN_API_KEY;
if(!key)throw new Error('Set ETHERSCAN_API_KEY, or upload deployment/standard-input.json through the Etherscan verification page.');
const file=path.join(root,'deployment','sepolia.json');const d=JSON.parse(fs.readFileSync(file));
const input=compile().input;
const endpoint='https://api.etherscan.io/v2/api';
const body=new URLSearchParams({apikey:key,chainid:'11155111',module:'contract',action:'verifysourcecode',contractaddress:d.address,
  sourceCode:JSON.stringify(input),codeformat:'solidity-standard-json-input',contractname:'contracts/MilestoneEscrow.sol:MilestoneEscrow',
  compilerversion:'v0.8.30+commit.73712a01',optimizationUsed:'1',runs:'200',evmVersion:'shanghai',constructorArguments:'',licenseType:'3'});
const submitted=await(await fetch(endpoint,{method:'POST',body})).json();
let response=submitted;
if(submitted.status==='1'){
  for(let i=0;i<20;i++){
    await delay(3000);
    const params=new URLSearchParams({apikey:key,chainid:'11155111',module:'contract',action:'checkverifystatus',guid:submitted.result});
    response=await(await fetch(`${endpoint}?${params}`)).json();
    if(!/pending|queue/i.test(response.result))break;
  }
}
console.log(response.result);
fs.writeFileSync(path.join(root,'deployment','verification-response.json'),JSON.stringify({checkedAt:new Date().toISOString(),address:d.address,response},null,2));
if(!/pass - verified|already verified/i.test(response.result))throw new Error('Etherscan verification is not confirmed.');
d.verificationStatus='verified';d.verificationCheckedAt=new Date().toISOString();fs.writeFileSync(file,JSON.stringify(d,null,2));
