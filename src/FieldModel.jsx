import React,{useMemo} from 'react';
import {buildVdcPlan,recoverVdcPlan} from './vdcPlan.js';
import VdcModel from './VdcModel.jsx';

export default function FieldModel({data,field,...props}){
 const {plan,error}=useMemo(()=>{
  try{return {plan:buildVdcPlan(data)};}
  catch(e){
   try{return {plan:{...recoverVdcPlan(data),invalid:true},error:e.message};}
   catch{return {error:e.message};}
  }
 },[data]);
 return <>
  {error&&<p className="info-box" role="alert">Revise o cronograma antes de simular. {error}</p>}
  {plan&&<VdcModel {...props} data={data} plan={plan} baseline={data.vdc?.baseline} initial={field}/>}
 </>;
}
