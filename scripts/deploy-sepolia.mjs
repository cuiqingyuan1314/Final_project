import fs from 'node:fs';
import path from 'node:path';
import {JsonRpcProvider,Wallet,NonceManager,ContractFactory,parseEther,keccak256,toUtf8Bytes} from 'ethers';
import solc from 'solc';
import {root,writeArtifacts} from './compile.mjs';
import {demonstrate} from './demo-flow.mjs';

const rpcUrl=process.env.SEPOLIA_RPC_URL;
const accountFile=process.env.ACCOUNTS_FILE;
if(!rpcUrl||!accountFile)throw new Error('Set SEPOLIA_RPC_URL and ACCOUNTS_FILE (a local JSON file with client, freelancer and arbitrator privateKey fields).');
const out=path.join(root,'deployment','sepolia.json');
if(fs.existsSync(out))throw new Error('deployment/sepolia.json already exists; inspect its receipts before redeploying.');
const provider=new JsonRpcProvider(rpcUrl,undefined,{cacheTimeout:-1});provider.pollingInterval=1500;
try{
  const network=await provider.getNetwork();if(network.chainId!==11155111n)throw new Error('Sepolia chain ID 11155111 required.');
  const keyData=JSON.parse(fs.readFileSync(accountFile,'utf8'));
  const signers=['client','freelancer','arbitrator'].map(role=>new NonceManager(new Wallet(keyData[role].privateKey,provider)));
  const addresses=await Promise.all(signers.map(s=>s.getAddress()));if(new Set(addresses).size!==3)throw new Error('Use three distinct role accounts.');
  const balance=await provider.getBalance(addresses[0]);
  if(balance<parseEther('0.003'))throw new Error('Fund the client testnet address with at least 0.003 Sepolia ETH.');
  const {artifacts,input}=writeArtifacts();const a=artifacts.MilestoneEscrow;
  const factory=new ContractFactory(a.abi,a.evm.bytecode.object,signers[0]);
  const fee=await provider.getFeeData();const deploymentRequest=await factory.getDeployTransaction();
  const estimate=await signers[0].estimateGas(deploymentRequest);
  if(estimate*(fee.maxFeePerGas??fee.gasPrice)>parseEther('0.02'))throw new Error('Estimated deployment fee exceeds 0.02 Sepolia ETH; retry when fees are lower.');
  if(balance<estimate*(fee.maxFeePerGas??fee.gasPrice)+parseEther('0.0012'))throw new Error('Client balance must cover deployment plus role funding and demo transactions.');
  const c=await factory.deploy();await c.waitForDeployment();const receipt=await c.deploymentTransaction().wait();
  const block=await provider.getBlock(receipt.blockNumber);
  assertBytecode(await provider.getCode(c.target),'0x'+a.evm.deployedBytecode.object);
  const result={network:'Sepolia',chainId:11155111,contractName:'MilestoneEscrow',address:c.target,deployer:addresses[0],roles:{client:addresses[0],freelancer:addresses[1],arbitrator:addresses[2]},
    deploymentTransaction:receipt.hash,deploymentBlock:receipt.blockNumber,deploymentGas:receipt.gasUsed.toString(),deployedAt:new Date(block.timestamp*1000).toISOString(),
    compiler:solc.version(),optimizer:input.settings.optimizer,evmVersion:'shanghai',constructorArguments:'0x',libraries:{},tool:`ethers 6.15.0 / Node ${process.version}`,
    explorer:`https://sepolia.etherscan.io/address/${c.target}#code`,sourceKeccak256:keccak256(toUtf8Bytes(input.sources['contracts/MilestoneEscrow.sol'].content)),runtimeMatches:true,verificationStatus:'pending',transactions:[]};
  const save=()=>fs.writeFileSync(out,JSON.stringify(result,null,2));save();console.log(`Deployed ${c.target}; runtime bytecode matches.`);
  for(let i=1;i<3;i++){
    const r=await(await signers[0].sendTransaction({to:addresses[i],value:parseEther('0.0005')})).wait();
    result.transactions.push({step:`fund ${i===1?'freelancer':'arbitrator'}`,hash:r.hash,block:r.blockNumber,gasUsed:r.gasUsed.toString()});save();
  }
  result.summary=await demonstrate(c,provider,signers,async tx=>{result.transactions.push(tx);save();console.log(`${tx.step}: ${tx.hash}`);});save();
}finally{provider.destroy();}
function assertBytecode(actual,expected){if(actual.toLowerCase()!==expected.toLowerCase())throw new Error('Deployed runtime does not match compilation.');}
