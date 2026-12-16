import { handleAps, ApsError } from '../server/aps.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({error:'Use POST.'});
  }
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
    return res.status(415).json({error:'Envie apenas os identificadores em JSON.'});
  let body;
  try { body = req.body; }
  catch { return res.status(400).json({error:'JSON inválido.'}); }
  try {
    const result = await handleAps(body, req.headers.authorization);
    return res.status(200).json(result);
  } catch (error) {
    // Exceptions and upstream bodies can contain temporary URLs or credentials.
    if (error instanceof ApsError) return res.status(error.code).json({error:error.message});
    return res.status(502).json({error:'Falha de comunicação. Consulte a situação do arquivo antes de tentar novamente.'});
  }
}
