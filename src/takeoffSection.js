import {disciplines,uid} from './model.js';
import {adoptTakeoff} from './takeoff.js';

const clean=value=>typeof value==='string'?value.trim().replace(/\s+/g,' '):'';

// Build a single project revision. Each CAD object keeps its own shape. Joining
// the contours of several streets would introduce nonexistent connecting lines.
export function createTakeoffSection(data,details,selection){
  const name=clean(details?.name),street=clean(details?.street);
  if(!name || name.length>200)throw Error('Informe um nome de até 200 caracteres para o trecho.');
  if(!disciplines.includes(details?.discipline))throw Error('Escolha a disciplina do trecho.');
  if(street.length>200)throw Error('Informe uma rua ou setor de até 200 caracteres.');
  if(data.sections.length>=1000)throw Error('Limite de 1.000 trechos por projeto.');
  const section={
    id:uid(),name,street:street||'A definir',discipline:details.discipline,
    origin:'takeoff',points:[],responsible:'A definir',deadline:'',blocked:false,notes:''
  };
  // adoptTakeoff derives the unit and target from the current inventory and
  // checks reservations, stale IDs, overlap and explicit review before saving.
  return adoptTakeoff({...data,sections:[...data.sections,section]},{...selection,sectionId:section.id});
}
