import assert from 'node:assert/strict';
import ganache from 'ganache';
import {BrowserProvider,ContractFactory,keccak256,toUtf8Bytes} from 'ethers';
import {compile} from '../scripts/compile.mjs';
export const DAY=86400n;
export const HASH=keccak256(toUtf8Bytes('Demo milestone delivery v1'));
export const {artifacts}=compile(true);
export const send=async promise=>(await promise).wait();
export async function fixture() {
  const rpc=ganache.provider({logging:{quiet:true},chain:{chainId:1337,hardfork:'shanghai',time:new Date('2026-11-29T00:00:00Z')},
    miner:{timestampIncrement:0},wallet:{totalAccounts:8,defaultBalance:100}});
  const provider=new BrowserProvider(rpc,undefined,{cacheTimeout:-1}); provider.pollingInterval=10;
  const accounts=await Promise.all(Array.from({length:8},(_,i)=>provider.getSigner(i)));
  const addresses=await Promise.all(accounts.map(s=>s.getAddress()));
  async function deploy(name,...args) {
    const a=artifacts[name];
    const c=await new ContractFactory(a.abi,a.evm.bytecode.object,accounts[0]).deploy(...args);
    await c.waitForDeployment();return c;
  }
  const escrow=await deploy('MilestoneEscrow');
  const now=async()=>BigInt((await provider.getBlock('latest')).timestamp);
  const time=async timestamp=>{await rpc.request({method:'evm_setTime',params:[Number(timestamp)*1000]});await rpc.request({method:'evm_mine',params:[]});assert.equal(await now(),timestamp);};
  async function create(amounts=[100n],opts={}) {
    const client=opts.client??accounts[0];
    const freelancer=opts.freelancer??addresses[1], arbitrator=opts.arbitrator??addresses[2];
    const base=await now();const deadlines=opts.deadlines??amounts.map((_,i)=>base+DAY*BigInt(5+i));
    const id=await escrow.nextAgreementId();
    const receipt=await send(escrow.connect(client).createAgreement(freelancer,arbitrator,amounts,deadlines,{value:amounts.reduce((a,b)=>a+b,0n)}));
    return {id,deadlines,receipt};
  }
  const events=(r,name)=>r.logs.flatMap(l=>{try{const e=escrow.interface.parseLog(l);return e?.name===name?[e.args]:[];}catch{return [];}});
  async function invariant() {
    let locked=0n;const creditOwners=new Set(addresses);
    for(let id=1n;id<await escrow.nextAgreementId();id++){
      const a=await escrow.getAgreement(id);let remaining=0n,count=0n;
      creditOwners.add(a.client);creditOwners.add(a.freelancer);
      for(let j=0n;j<await escrow.milestoneCount(id);j++){
        const m=await escrow.getMilestone(id,j);if(m.state!==3n){remaining+=m.amount;count++;}
      }
      assert.equal(a.remaining,remaining);assert.equal(a.unsettledCount,count);
      assert.equal(a.state===2n,count===0n);locked+=remaining;
    }
    let credits=0n;for(const a of creditOwners)credits+=await escrow.credits(a);
    assert.equal(await escrow.totalEscrow(),locked);assert.equal(await escrow.totalCredits(),credits);
    assert.ok(locked+credits<=await provider.getBalance(await escrow.getAddress()));
  }
  return {rpc,provider,accounts,addresses,escrow,now,time,create,deploy,events,invariant,
    close:async()=>{provider.destroy();await rpc.disconnect();}};
}
export async function reverts(c,fn,errorName) {
  await assert.rejects(fn, e=>{
    const data=e.data??e.info?.error?.data?.result;
    let name;try{name=c.interface.parseError(data)?.name;}catch{}
    assert.equal(name,errorName,`Expected ${errorName}; received ${e.shortMessage??e.message}`);return true;
  });
}
