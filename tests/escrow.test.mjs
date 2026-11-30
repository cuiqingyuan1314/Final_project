import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ZeroAddress,ZeroHash} from 'ethers';
import {fixture,send,reverts,DAY,HASH} from './helpers.mjs';
import {root} from '../scripts/compile.mjs';
const results=[];
async function check(id,purpose,preconditions,steps,expected,run){
  await test(`${id} ${purpose}`,async()=>{
    const f=await fixture();const started=Date.now();
    const record={id,purpose,preconditions,steps,expected};
    try{await run(f);await f.invariant();record.actual=expected;record.status='PASS';}
    catch(e){record.actual=e.message;record.status='FAIL';throw e;}
    finally{record.durationMs=Date.now()-started;results.push(record);await f.close();}
  });
}
const active=async f=>{const x=await f.create();await send(f.escrow.connect(f.accounts[1]).acceptAgreement(x.id));return x;};
const submitted=async f=>{const x=await active(f);await send(f.escrow.connect(f.accounts[1]).submitEvidence(x.id,0,HASH));return x;};
const disputed=async f=>{const x=await submitted(f);await send(f.escrow.dispute(x.id,0));return x;};
await check('T01','Full funding and creation events','Fresh contract','Create budgets of 100 and 15 wei with one and five milestones',
  'IDs 1 and 2; budgets and milestone counts match; AgreementCreated records roles and deposit',async f=>{
  const a=await f.create();const b=await f.create([1n,2n,3n,4n,5n]);assert.equal(a.id,1n);assert.equal(b.id,2n);
  assert.equal(await f.escrow.milestoneCount(a.id),1n);assert.equal(await f.escrow.milestoneCount(b.id),5n);
  const event=f.events(a.receipt,'AgreementCreated')[0];assert.equal(event.client,f.addresses[0]);assert.equal(event.freelancer,f.addresses[1]);
  assert.equal(event.arbitrator,f.addresses[2]);assert.equal(event.budget,100n);assert.equal(await f.escrow.totalEscrow(),115n);
});
await check('T02','Role validation','Fresh contract','Try zero freelancer, zero arbitrator and each pair of equal roles',
  'All five calls revert InvalidAddress; no agreement created',async f=>{
  for(const [w,a] of [[ZeroAddress,f.addresses[2]],[f.addresses[1],ZeroAddress],[f.addresses[0],f.addresses[2]],[f.addresses[1],f.addresses[0]],[f.addresses[1],f.addresses[1]]])
    await reverts(f.escrow,()=>f.escrow.createAgreement.staticCall(w,a,[1],[9999999999n],{value:1}),'InvalidAddress');
  assert.equal(await f.escrow.nextAgreementId(),1n);
});
await check('T03','Milestone and deposit validation','Fresh contract','Try 0/6 milestones, unequal array lengths, zero amount, underpayment and overpayment',
  'InvalidMilestones or InvalidAmount; deposit remains zero',async f=>{
  const d=(await f.now())+5n*DAY;
  for(const [amounts,deadlines] of [[[],[]],[Array(6).fill(1),Array.from({length:6},(_,i)=>d+BigInt(i))],[[1,2],[d]]])
    await reverts(f.escrow,()=>f.escrow.createAgreement.staticCall(f.addresses[1],f.addresses[2],amounts,deadlines),'InvalidMilestones');
  for(const [amount,value] of [[0,0],[100,99],[100,101]])
    await reverts(f.escrow,()=>f.escrow.createAgreement.staticCall(f.addresses[1],f.addresses[2],[amount],[d],{value}),'InvalidAmount');
  assert.equal(await f.escrow.totalEscrow(),0n);
});
await check('T04','Deadline ordering','Fresh contract','Try first deadline at/before acceptance, equal/decreasing deadlines; create at acceptance plus one second',
  'InvalidDeadline for invalid arrays; the minimum valid deadline succeeds',async f=>{
  const t=await f.now();
  for(const ds of [[t],[t+2n*DAY],[t+3n*DAY,t+3n*DAY],[t+4n*DAY,t+3n*DAY]])
    await reverts(f.escrow,()=>f.escrow.createAgreement.staticCall(f.addresses[1],f.addresses[2],ds.map(()=>1),ds,{value:ds.length}),'InvalidDeadline');
  await f.create([1n],{deadlines:[t+2n*DAY+1n]});
});
await check('T05','Unknown identifiers','Fresh contract and one valid agreement','Query ID 0/1 before creation; query milestone 1/999 after creation; call state-changing functions with unknown IDs',
  'InvalidAgreement and InvalidMilestone errors',async f=>{
  for(const id of [0,1])for(const query of [()=>f.escrow.getAgreement(id),()=>f.escrow.getMilestone(id,0),()=>f.escrow.milestoneCount(id)])await reverts(f.escrow,query,'InvalidAgreement');
  for(const call of [()=>f.escrow.acceptAgreement.staticCall(1),()=>f.escrow.expireUnaccepted.staticCall(1),()=>f.escrow.settleTimeout.staticCall(1,0)])await reverts(f.escrow,call,'InvalidAgreement');
  const {id}=await active(f);for(const j of [1,999]){
    await reverts(f.escrow,()=>f.escrow.getMilestone(id,j),'InvalidMilestone');
    await reverts(f.escrow,()=>f.escrow.connect(f.accounts[1]).submitEvidence.staticCall(id,j,HASH),'InvalidMilestone');
  }
});
await check('T06','Acceptance authorization and duplicates','Awaiting agreement','Outsider accepts; freelancer accepts; freelancer accepts again; call unaccepted timeout',
  'Unauthorized, then Active and AgreementAccepted, then InvalidState',async f=>{
  const {id}=await f.create();await reverts(f.escrow,()=>f.escrow.connect(f.accounts[3]).acceptAgreement.staticCall(id),'Unauthorized');
  const r=await send(f.escrow.connect(f.accounts[1]).acceptAgreement(id));assert.equal(f.events(r,'AgreementAccepted').length,1);
  assert.equal((await f.escrow.getAgreement(id)).state,1n);
  await reverts(f.escrow,()=>f.escrow.connect(f.accounts[1]).acceptAgreement.staticCall(id),'InvalidState');
  await reverts(f.escrow,()=>f.escrow.expireUnaccepted.staticCall(id),'InvalidState');
});
await check('T07','Unaccepted agreements block work','Awaiting agreement','Attempt submit, approve, dispute, resolve and milestone timeout',
  'All calls revert InvalidState',async f=>{
  const {id}=await f.create();for(const call of [()=>f.escrow.connect(f.accounts[1]).submitEvidence.staticCall(id,0,HASH),()=>f.escrow.approve.staticCall(id,0),()=>f.escrow.dispute.staticCall(id,0),()=>f.escrow.connect(f.accounts[2]).resolveDispute.staticCall(id,0,0),()=>f.escrow.settleTimeout.staticCall(id,0)])await reverts(f.escrow,call,'InvalidState');
});
for(const offset of [-1n,0n,1n])await check(`T08${offset<0?'a':offset===0n?'b':'c'}`,'Acceptance deadline boundary','Awaiting five-milestone agreement',`Set timestamp to acceptance deadline ${offset<0?'- 1':offset===0n?'':' + 1'} second; try acceptance and timeout`,
  offset<0?'Acceptance succeeds; timeout reverts TooEarly':'Acceptance reverts DeadlinePassed; outsider timeout refunds 15 wei and closes all five milestones',async f=>{
  const {id}=await f.create([1n,2n,3n,4n,5n]);await f.time((await f.escrow.getAgreement(id)).acceptanceDeadline+offset);
  if(offset<0){await reverts(f.escrow,()=>f.escrow.expireUnaccepted.staticCall(id),'TooEarly');await send(f.escrow.connect(f.accounts[1]).acceptAgreement(id));}
  else{await reverts(f.escrow,()=>f.escrow.connect(f.accounts[1]).acceptAgreement.staticCall(id),'DeadlinePassed');
    const r=await send(f.escrow.connect(f.accounts[3]).expireUnaccepted(id));assert.equal(f.events(r,'MilestoneSettled').length,5);assert.equal(f.events(r,'AgreementClosed').length,1);assert.equal(await f.escrow.credits(f.addresses[0]),15n);
    await reverts(f.escrow,()=>f.escrow.expireUnaccepted.staticCall(id),'InvalidState');}
});
await check('T09','Evidence and state validation','Active agreement','Submit as outsider; submit zero hash; approve/dispute/resolve before submission; submit valid hash; submit again',
  'Unauthorized, InvalidEvidence and InvalidState errors; evidence and three-day review recorded once',async f=>{
  const {id}=await active(f);
  await reverts(f.escrow,()=>f.escrow.submitEvidence.staticCall(id,0,HASH),'Unauthorized');
  await reverts(f.escrow,()=>f.escrow.connect(f.accounts[1]).submitEvidence.staticCall(id,0,ZeroHash),'InvalidEvidence');
  for(const call of [()=>f.escrow.approve.staticCall(id,0),()=>f.escrow.dispute.staticCall(id,0),()=>f.escrow.connect(f.accounts[2]).resolveDispute.staticCall(id,0,50)])await reverts(f.escrow,call,'InvalidState');
  const t=await f.now(),r=await send(f.escrow.connect(f.accounts[1]).submitEvidence(id,0,HASH));const m=await f.escrow.getMilestone(id,0);
  assert.equal(m.evidenceHash,HASH);assert.equal(m.reviewDeadline,t+3n*DAY);assert.equal(m.state,1n);assert.equal(f.events(r,'EvidenceSubmitted')[0].evidenceHash,HASH);
  await reverts(f.escrow,()=>f.escrow.connect(f.accounts[1]).submitEvidence.staticCall(id,0,HASH),'InvalidState');
});
for(const offset of [-1n,0n,1n])await check(`T10${offset<0?'a':offset===0n?'b':'c'}`,'Submission deadline boundary','Active funded milestone',`Set timestamp to submission deadline offset ${offset}; submit and timeout`,
  offset<0?'Submission succeeds and timeout is TooEarly':'Submission is DeadlinePassed; outsider timeout credits client 100 wei',async f=>{
  const {id,deadlines}=await active(f);await f.time(deadlines[0]+offset);
  if(offset<0){await reverts(f.escrow,()=>f.escrow.settleTimeout.staticCall(id,0),'TooEarly');await send(f.escrow.connect(f.accounts[1]).submitEvidence(id,0,HASH));}
  else{await reverts(f.escrow,()=>f.escrow.connect(f.accounts[1]).submitEvidence.staticCall(id,0,HASH),'DeadlinePassed');
    const r=await send(f.escrow.connect(f.accounts[3]).settleTimeout(id,0));assert.equal(await f.escrow.credits(f.addresses[0]),100n);assert.equal(f.events(r,'MilestoneSettled')[0].reason,2n);}
});
await check('T11','Approval and repeated settlement','Submitted milestone','Try outsider approval/dispute; client approves; retry all settlement and work functions',
  'Only client succeeds; worker credit 100; MilestoneSettled and AgreementClosed; repeated calls InvalidState',async f=>{
  const {id}=await submitted(f);for(const method of ['approve','dispute'])await reverts(f.escrow,()=>f.escrow.connect(f.accounts[3])[method].staticCall(id,0),'Unauthorized');
  const r=await send(f.escrow.approve(id,0));const e=f.events(r,'MilestoneSettled')[0];assert.equal(e.freelancerAmount,100n);assert.equal(e.clientAmount,0n);assert.equal(e.reason,0n);assert.equal(f.events(r,'AgreementClosed').length,1);
  assert.equal(await f.escrow.credits(f.addresses[1]),100n);
  for(const call of [()=>f.escrow.approve.staticCall(id,0),()=>f.escrow.dispute.staticCall(id,0),()=>f.escrow.settleTimeout.staticCall(id,0),()=>f.escrow.connect(f.accounts[1]).submitEvidence.staticCall(id,0,HASH),()=>f.escrow.connect(f.accounts[2]).resolveDispute.staticCall(id,0,100)])await reverts(f.escrow,call,'InvalidState');
});
for(const offset of [-1n,0n,1n])await check(`T12${offset<0?'a':offset===0n?'b':'c'}`,'Review deadline boundary','Two submitted milestones',`At review deadline offset ${offset}, attempt approval, dispute and timeout`,
  offset<0?'Approval and dispute succeed on separate milestones; timeout is TooEarly':'Approval and dispute are DeadlinePassed; timeout credits worker 200 wei',async f=>{
  const {id}=await f.create([100n,100n]);await send(f.escrow.connect(f.accounts[1]).acceptAgreement(id));
  for(let j=0;j<2;j++)await send(f.escrow.connect(f.accounts[1]).submitEvidence(id,j,HASH));await f.time((await f.escrow.getMilestone(id,0)).reviewDeadline+offset);
  if(offset<0){await reverts(f.escrow,()=>f.escrow.settleTimeout.staticCall(id,0),'TooEarly');await send(f.escrow.approve(id,0));await send(f.escrow.dispute(id,1));}
  else{await reverts(f.escrow,()=>f.escrow.approve.staticCall(id,0),'DeadlinePassed');await reverts(f.escrow,()=>f.escrow.dispute.staticCall(id,1),'DeadlinePassed');
    for(let j=0;j<2;j++){const r=await send(f.escrow.connect(f.accounts[3]).settleTimeout(id,j));assert.equal(f.events(r,'MilestoneSettled')[0].reason,3n);}assert.equal(await f.escrow.credits(f.addresses[1]),200n);}
});
await check('T13','Arbitration access, bounds and duplicate dispute','Submitted milestone','Open dispute; repeat dispute/approve; outsider resolves; arbitrator awards amount plus one; award 37',
  'DisputeOpened; invalid state/role/amount rejected; worker 37 and client 63 wei',async f=>{
  const {id}=await submitted(f),t=await f.now();const r=await send(f.escrow.dispute(id,0));
  assert.equal(f.events(r,'DisputeOpened')[0].arbitrationDeadline,t+7n*DAY);
  for(const method of ['approve','dispute'])await reverts(f.escrow,()=>f.escrow[method].staticCall(id,0),'InvalidState');
  await reverts(f.escrow,()=>f.escrow.resolveDispute.staticCall(id,0,37),'Unauthorized');
  await reverts(f.escrow,()=>f.escrow.connect(f.accounts[2]).resolveDispute.staticCall(id,0,101),'InvalidAmount');
  const s=await send(f.escrow.connect(f.accounts[2]).resolveDispute(id,0,37));assert.equal(f.events(s,'MilestoneSettled')[0].reason,4n);
  assert.equal(await f.escrow.credits(f.addresses[1]),37n);assert.equal(await f.escrow.credits(f.addresses[0]),63n);
});
for(const award of [0n,100n])await check(`T14${award===0n?'a':'b'}`,'Arbitration endpoint awards','Disputed 100 wei milestone',`Arbitrator awards ${award} wei`,
  `Worker ${award} wei; client ${100n-award} wei; agreement closes`,async f=>{const {id}=await disputed(f);await send(f.escrow.connect(f.accounts[2]).resolveDispute(id,0,award));assert.equal(await f.escrow.credits(f.addresses[1]),award);assert.equal(await f.escrow.credits(f.addresses[0]),100n-award);});
for(const offset of [-1n,0n,1n])await check(`T15${offset<0?'a':offset===0n?'b':'c'}`,'Arbitration deadline boundary','Disputed milestone',`At arbitration deadline offset ${offset}, try resolution and timeout`,
  offset<0?'Resolution succeeds; timeout is TooEarly':'Resolution is DeadlinePassed; timeout splits 50/50 wei',async f=>{
  const {id}=await disputed(f);await f.time((await f.escrow.getMilestone(id,0)).arbitrationDeadline+offset);
  if(offset<0){await reverts(f.escrow,()=>f.escrow.settleTimeout.staticCall(id,0),'TooEarly');await send(f.escrow.connect(f.accounts[2]).resolveDispute(id,0,100));}
  else{await reverts(f.escrow,()=>f.escrow.connect(f.accounts[2]).resolveDispute.staticCall(id,0,100),'DeadlinePassed');const r=await send(f.escrow.connect(f.accounts[3]).settleTimeout(id,0));assert.equal(f.events(r,'MilestoneSettled')[0].reason,5n);assert.equal(await f.escrow.credits(f.addresses[0]),50n);assert.equal(await f.escrow.credits(f.addresses[1]),50n);}
});
await check('T16','Odd-wei timeout rounding','Two disputed milestones of 1 and 101 wei','Let both arbitration windows expire and settle',
  'Worker receives 50 wei; client 52 wei; no dust remains locked',async f=>{
  const {id}=await f.create([1n,101n]);await send(f.escrow.connect(f.accounts[1]).acceptAgreement(id));for(let j=0;j<2;j++){await send(f.escrow.connect(f.accounts[1]).submitEvidence(id,j,HASH));await send(f.escrow.dispute(id,j));}
  await f.time((await f.escrow.getMilestone(id,0)).arbitrationDeadline);for(let j=0;j<2;j++)await send(f.escrow.settleTimeout(id,j));
  assert.equal(await f.escrow.credits(f.addresses[0]),52n);assert.equal(await f.escrow.credits(f.addresses[1]),50n);
});
await check('T17','Independent milestones and agreements','Two agreements with different clients and workers','Settle milestone 1 before 0; settle second agreement; attempt cross-agreement authorization; finish first',
  'Balances and permissions stay separate; each agreement closes only after its final settlement',async f=>{
  const a=await f.create([100n,200n]);const b=await f.create([300n],{client:f.accounts[3],freelancer:f.addresses[4],arbitrator:f.addresses[5]});
  await send(f.escrow.connect(f.accounts[1]).acceptAgreement(a.id));await send(f.escrow.connect(f.accounts[4]).acceptAgreement(b.id));
  await send(f.escrow.connect(f.accounts[1]).submitEvidence(a.id,1,HASH));await send(f.escrow.approve(a.id,1));
  assert.equal((await f.escrow.getAgreement(a.id)).state,1n);assert.equal((await f.escrow.getAgreement(a.id)).remaining,100n);
  await reverts(f.escrow,()=>f.escrow.connect(f.accounts[1]).submitEvidence.staticCall(b.id,0,HASH),'Unauthorized');
  await send(f.escrow.connect(f.accounts[4]).submitEvidence(b.id,0,HASH));await send(f.escrow.connect(f.accounts[3]).approve(b.id,0));await f.invariant();
  await reverts(f.escrow,()=>f.escrow.approve.staticCall(a.id,1),'InvalidState');
  await f.time(a.deadlines[0]);await send(f.escrow.settleTimeout(a.id,0));assert.equal(await f.escrow.credits(f.addresses[0]),100n);assert.equal(await f.escrow.credits(f.addresses[1]),200n);assert.equal(await f.escrow.credits(f.addresses[4]),300n);
});
await check('T18','Withdrawal ownership, recipient and duplicates','Worker credit 100 wei','Outsider withdraws; worker uses zero recipient; worker sends to a fresh account; retry withdrawal',
  'NoCredit and InvalidAddress errors; recipient gains exactly 100 wei; Withdrawal event; no double withdrawal',async f=>{
  const {id}=await submitted(f);await send(f.escrow.approve(id,0));
  await reverts(f.escrow,()=>f.escrow.withdraw.staticCall(f.addresses[0]),'NoCredit');
  await reverts(f.escrow,()=>f.escrow.connect(f.accounts[1]).withdraw.staticCall(ZeroAddress),'InvalidAddress');
  const before=await f.provider.getBalance(f.addresses[6]);const r=await send(f.escrow.connect(f.accounts[1]).withdraw(f.addresses[6]));
  assert.equal(await f.provider.getBalance(f.addresses[6]),before+100n);assert.equal(await f.escrow.credits(f.addresses[1]),0n);assert.equal(f.events(r,'Withdrawal')[0].amount,100n);
  await reverts(f.escrow,()=>f.escrow.connect(f.accounts[1]).withdraw.staticCall(f.addresses[6]),'NoCredit');
});
await check('T19','Failed transfers restore credit','Worker credit and rejecting receiver','Send a real withdrawal transaction to rejecting contract, then retry to another recipient',
  'Failed transaction status 0; credit and totalCredits unchanged; retry succeeds',async f=>{
  const {id}=await submitted(f);await send(f.escrow.approve(id,0));const receiver=await f.deploy('TestReceiver');await send(receiver.configure(ZeroAddress,'0x',true));
  await reverts(f.escrow,()=>f.escrow.connect(f.accounts[1]).withdraw.staticCall(receiver.target),'TransferFailed');
  await assert.rejects(()=>send(f.escrow.connect(f.accounts[1]).withdraw(receiver.target,{gasLimit:200000})),e=>{assert.equal(e.receipt.status,0);assert.equal(e.receipt.logs.length,0);return true;});
  assert.equal(await f.escrow.credits(f.addresses[1]),100n);assert.equal(await f.escrow.totalCredits(),100n);await send(f.escrow.connect(f.accounts[1]).withdraw(f.addresses[6]));
});
await check('T20','Receiver cannot block settlement','Contract freelancer rejects Ether','Contract accepts and submits; client approves; contract withdraws to a different recipient',
  'Approval succeeds without sending Ether; contract credit is withdrawable to chosen recipient',async f=>{
  const w=await f.deploy('TestReceiver');await send(w.configure(ZeroAddress,'0x',true));const {id}=await f.create([100n],{freelancer:w.target});
  for(const [method,args] of [['acceptAgreement',[id]],['submitEvidence',[id,0,HASH]]])await send(w.execute(f.escrow.target,f.escrow.interface.encodeFunctionData(method,args)));
  await send(f.escrow.approve(id,0));assert.equal(await f.escrow.credits(w.target),100n);
  const before=await f.provider.getBalance(f.addresses[6]);await send(w.execute(f.escrow.target,f.escrow.interface.encodeFunctionData('withdraw',[f.addresses[6]])));
  assert.equal(await f.provider.getBalance(f.addresses[6]),before+100n);
});
await check('T21','Reentrant withdrawal','Contract freelancer owns 100 wei credit','Receiver callback attempts withdraw during its own withdrawal',
  'Callback attempted and rejected; outer withdrawal succeeds once; balance and credit become zero',async f=>{
  const w=await f.deploy('TestReceiver');const {id}=await f.create([100n],{freelancer:w.target});
  for(const [method,args] of [['acceptAgreement',[id]],['submitEvidence',[id,0,HASH]]])await send(w.execute(f.escrow.target,f.escrow.interface.encodeFunctionData(method,args)));
  await send(f.escrow.approve(id,0));const call=f.escrow.interface.encodeFunctionData('withdraw',[w.target]);await send(w.configure(f.escrow.target,call,false));
  await send(w.execute(f.escrow.target,call));assert.equal(await w.attempted(),true);assert.equal(await w.callbackSucceeded(),false);
  assert.equal(await f.provider.getBalance(w.target),100n);assert.equal(await f.escrow.credits(w.target),0n);assert.equal(await f.provider.getBalance(f.escrow.target),0n);
});
await check('T22','Forced Ether and surplus accounting','Active 100 wei escrow','Force 17 wei into contract; approve and withdraw the 100 wei budget',
  'Unsolicited Ether creates no credit; liability accounting holds with 17 wei surplus',async f=>{
  const {id}=await submitted(f);await f.deploy('ForceEther',f.escrow.target,{value:17n});assert.equal(await f.provider.getBalance(f.escrow.target),117n);await f.invariant();
  await send(f.escrow.approve(id,0));await send(f.escrow.connect(f.accounts[1]).withdraw(f.addresses[1]));assert.equal(await f.provider.getBalance(f.escrow.target),17n);assert.equal(await f.escrow.totalCredits(),0n);
});
await check('T23','Model-based mixed settlement sequence','Eight agreements, one to five milestones each','Use fixed seed 5760 for amounts and settlement paths; compare each state and credit to independent model',
  'Every transition conserves the modeled budget; final withdrawals leave zero liabilities and zero balance',async f=>{
  let seed=5760;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};let worker=0n,client=0n;
  for(let i=0;i<8;i++){
    const amounts=Array.from({length:1+(rand()%5)},()=>BigInt(1+rand()%1000));const {id,deadlines}=await f.create(amounts);await send(f.escrow.connect(f.accounts[1]).acceptAgreement(id));
    const deferred=[];
    for(let j=0;j<amounts.length;j++){
      const mode=rand()%4,amount=amounts[j];
      if(mode===0){deferred.push([j,mode]);continue;}
      await send(f.escrow.connect(f.accounts[1]).submitEvidence(id,j,HASH));
      if(mode===1){await send(f.escrow.approve(id,j));worker+=amount;}
      else if(mode===2){await send(f.escrow.dispute(id,j));const award=BigInt(rand())%(amount+1n);await send(f.escrow.connect(f.accounts[2]).resolveDispute(id,j,award));worker+=award;client+=amount-award;}
      else deferred.push([j,mode]);await f.invariant();
    }
    await f.time(deadlines.at(-1)+10n*DAY);
    for(const [j,mode] of deferred){await send(f.escrow.connect(f.accounts[3]).settleTimeout(id,j));if(mode===0)client+=amounts[j];else worker+=amounts[j];await f.invariant();}
    assert.equal(await f.escrow.credits(f.addresses[0]),client);assert.equal(await f.escrow.credits(f.addresses[1]),worker);
  }
  for(const i of [0,1])if(await f.escrow.credits(f.addresses[i])>0n)await send(f.escrow.connect(f.accounts[i]).withdraw(f.addresses[6]));
  assert.equal(await f.provider.getBalance(f.escrow.target),0n);assert.equal(await f.escrow.totalEscrow(),0n);assert.equal(await f.escrow.totalCredits(),0n);
});
await check('T24','Settlement during a withdrawal callback','Contract freelancer has credit and a second submitted milestone','Withdraw first credit while callback settles expired review on second milestone; withdraw new credit',
  'First transfer pays 100 wei; new 200 wei credit survives; second withdrawal pays 200 wei; accounting balances',async f=>{
  const w=await f.deploy('TestReceiver');const {id}=await f.create([100n,200n],{freelancer:w.target});
  await send(w.execute(f.escrow.target,f.escrow.interface.encodeFunctionData('acceptAgreement',[id])));
  for(let j=0;j<2;j++)await send(w.execute(f.escrow.target,f.escrow.interface.encodeFunctionData('submitEvidence',[id,j,HASH])));
  await send(f.escrow.approve(id,0));await f.time((await f.escrow.getMilestone(id,1)).reviewDeadline);
  await send(w.configure(f.escrow.target,f.escrow.interface.encodeFunctionData('settleTimeout',[id,1]),false));
  const withdraw=f.escrow.interface.encodeFunctionData('withdraw',[w.target]);const receipt=await send(w.execute(f.escrow.target,withdraw));
  assert.deepEqual(receipt.logs.map(l=>f.escrow.interface.parseLog(l).name),['Withdrawal','MilestoneSettled','AgreementClosed']);
  assert.equal(await w.callbackSucceeded(),true);assert.equal(await f.provider.getBalance(w.target),100n);
  assert.equal(await f.escrow.credits(w.target),200n);assert.equal(await f.escrow.totalCredits(),200n);await f.invariant();
  await send(w.execute(f.escrow.target,withdraw));assert.equal(await f.provider.getBalance(w.target),300n);assert.equal(await f.escrow.credits(w.target),0n);
});
fs.mkdirSync(path.join(root,'tests','results'),{recursive:true});
fs.writeFileSync(path.join(root,'tests','results','test-results.json'),JSON.stringify({executedAt:new Date().toISOString(),node:process.version,chainId:1337,seed:5760,total:results.length,passed:results.filter(x=>x.status==='PASS').length,cases:results},null,2));
