import assert from 'node:assert/strict';
import {parseEther,keccak256,toUtf8Bytes} from 'ethers';

export async function demonstrate(escrow,provider,signers,record) {
  const addresses=await Promise.all(signers.map(x=>x.getAddress()));
  const [client,worker,arbitrator]=signers;
  const step=async(name,txPromise)=>{
    const receipt=await(await txPromise).wait();assert.equal(receipt.status,1);
    const block=await provider.getBlock(receipt.blockNumber);
    const data={step:name,hash:receipt.hash,block:receipt.blockNumber,gasUsed:receipt.gasUsed.toString(),timestamp:new Date(block.timestamp*1000).toISOString(),
      events:receipt.logs.flatMap(l=>{try{const e=escrow.interface.parseLog(l);return e?[{name:e.name,args:Array.from(e.args,x=>typeof x==='bigint'?x.toString():x)}]:[];}catch{return [];}})};
    await record(data);return receipt;
  };
  const amount=parseEther('0.00001');
  const now=BigInt((await provider.getBlock('latest')).timestamp);
  const id=await escrow.nextAgreementId();
  await step('createAgreement',escrow.connect(client).createAgreement(addresses[1],addresses[2],[amount,amount],[now+5n*86400n,now+6n*86400n],{value:amount*2n}));
  await step('acceptAgreement',escrow.connect(worker).acceptAgreement(id));
  const evidenceA=keccak256(toUtf8Bytes('Demo milestone A: homepage mockup v1'));
  const evidenceB=keccak256(toUtf8Bytes('Demo milestone B: API specification v1'));
  await step('submitEvidence A',escrow.connect(worker).submitEvidence(id,0,evidenceA));
  await step('approve A',escrow.connect(client).approve(id,0));
  await step('submitEvidence B',escrow.connect(worker).submitEvidence(id,1,evidenceB));
  await step('dispute B',escrow.connect(client).dispute(id,1));
  const workerAward=amount*3n/5n;
  await step('resolveDispute B 60/40',escrow.connect(arbitrator).resolveDispute(id,1,workerAward));
  assert.equal((await escrow.getAgreement(id)).state,2n);
  assert.equal(await escrow.credits(addresses[1]),amount+workerAward);
  assert.equal(await escrow.credits(addresses[0]),amount-workerAward);
  await step('withdraw freelancer credit',escrow.connect(worker).withdraw(addresses[1]));
  await step('withdraw client credit',escrow.connect(client).withdraw(addresses[0]));
  assert.equal(await escrow.totalEscrow(),0n);assert.equal(await escrow.totalCredits(),0n);
  return {agreementId:id.toString(),budgetWei:(amount*2n).toString(),freelancerPaidWei:(amount+workerAward).toString(),clientRefundWei:(amount-workerAward).toString(),
    evidence:{milestoneA:{text:'Demo milestone A: homepage mockup v1',hash:evidenceA},milestoneB:{text:'Demo milestone B: API specification v1',hash:evidenceB}},
    finalState:'Closed',totalEscrow:'0',totalCredits:'0',balanceWei:(await provider.getBalance(escrow.target)).toString()};
}
