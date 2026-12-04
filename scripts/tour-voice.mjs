// Gera a narração do tour com voz natural (Gemini TTS). Roda uma vez no Mac:
//   node scripts/tour-voice.mjs            → gera os 12 áudios em public/tour-audio
//   node scripts/tour-voice.mjs --amostras → gera o passo 2 em 4 vozes para você escolher
//   VOZ=Achird node scripts/tour-voice.mjs → usa outra voz
// A chave vem do Secret Manager (firebase functions:secrets:access), nunca fica em arquivo.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, unlinkSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('..', import.meta.url).pathname;
const out = `${root}public/tour-audio`;
mkdirSync(out, { recursive: true });
const { style, steps } = JSON.parse(readFileSync(`${root}services/tourNarration.json`, 'utf8'));
let MODEL = process.env.MODELO || 'gemini-2.5-pro-preview-tts';
const key = process.env.GEMINI_API_KEY || execSync('firebase functions:secrets:access GEMINI_API_KEY', { cwd: root, encoding: 'utf8' }).trim();
const hasAfconvert = (() => { try { execSync('which afconvert', { stdio: 'ignore' }); return true; } catch { return false; } })();

function wav(pcm, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
async function tts(text, voice) {
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${style}\n\n${text}` }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
      }),
    });
    const j = await r.json().catch(() => ({}));
    const data = j?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData?.data;
    if (data) return Buffer.from(data, 'base64');
    console.log(`  tentativa ${tentativa} falhou: ${j?.error?.message || r.status}`);
    if (r.status === 404 && MODEL !== 'gemini-2.5-flash-preview-tts') { MODEL = 'gemini-2.5-flash-preview-tts'; console.log('  usando o modelo Flash'); }
    await new Promise((s) => setTimeout(s, 4000 * tentativa));
  }
  throw new Error('Gemini TTS não respondeu.');
}
function save(pcm, name) {
  const w = `${out}/${name}.wav`;
  writeFileSync(w, wav(pcm));
  if (!hasAfconvert) return `${name}.wav`;
  execSync(`afconvert -f m4af -d aac -b 64000 "${w}" "${out}/${name}.m4a"`);
  unlinkSync(w);
  return `${name}.m4a`;
}

if (process.argv.includes('--amostras')) {
  for (const v of ['Sulafat', 'Achird', 'Aoede', 'Charon']) {
    console.log(`voz ${v}…`);
    const f = save(await tts(steps[1], v), `amostra-${v}`);
    console.log(`  ok: public/tour-audio/${f}`);
  }
  console.log('\nOuça com: open public/tour-audio  (depois apague as amostras)');
  process.exit(0);
}

const voice = process.env.VOZ || 'Sulafat';
const manPath = `${out}/manifest.json`;
const old = existsSync(manPath) ? JSON.parse(readFileSync(manPath, 'utf8')) : { files: {} };
const files = {};
for (let i = 0; i < steps.length; i++) {
  const hash = createHash('sha1').update(`${MODEL}|${voice}|${style}|${steps[i]}`).digest('hex').slice(0, 10);
  const prev = old.files?.[i];
  if (prev?.hash === hash && existsSync(`${out}/${prev.file}`)) { files[i] = prev; console.log(`passo ${i + 1}: sem mudança`); continue; }
  console.log(`passo ${i + 1}/${steps.length}…`);
  const file = save(await tts(steps[i], voice), `passo-${i + 1}-${hash}`);
  if (prev?.file && prev.file !== file && existsSync(`${out}/${prev.file}`)) unlinkSync(`${out}/${prev.file}`);
  files[i] = { file, hash };
}
writeFileSync(manPath, JSON.stringify({ voice, model: MODEL, files }, null, 2));
console.log(`\nPronto: ${steps.length} áudios com a voz ${voice}.`);
