// Usage (from D:\AI Video): node scripts/make_synth_sfx.mjs
// Makes the sound-design layers the sample packs don't have, with ffmpeg only (nothing downloaded), into audio/synth/:
//   sub-boom-*.wav     deep sub-bass hit under the biggest moments (felt more than heard, like a trailer)
//   sub-drop-*.wav     falling sub sweep for a reveal
//   reverse-*.wav      reversed whooshes / risers that swell INTO a hit (their loudest point is the end)
//   room-tone-*.wav    quiet room / balcony air bed, so the reel never sits in digital silence
//   air-*.wav          soft high "air" layer for open, outdoor scenes
// and adds them to factory/sfx/library.json (roles: sub, reverse, ambience).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const OUT = "audio/synth";
fs.mkdirSync(OUT, { recursive: true });
const ff = (args, name) => {
  const out = path.posix.join(OUT, name);
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args.slice(0, -1), out], { encoding: "utf8" }); // the last arg is the file name
  if (r.status !== 0) throw new Error(`${name}: ${r.stderr}`);
  return out;
};
const made = { sub: [], reverse: [], ambience: [] };

// sub booms: a sine that falls in pitch with a fast attack and a long tail, plus a short click for punch
for (const [n, f0, f1, dec] of [["a", 62, 34, 2.6], ["b", 55, 30, 2.0], ["c", 70, 40, 3.2]]) {
  const name = `sub-boom-${n}.wav`;
  made.sub.push(ff(["-f", "lavfi", "-i", `aevalsrc=exprs='0.95*sin(2*PI*(${f1}*t+(${f0}-${f1})*(1-exp(-4*t))/4))*exp(-${dec}*t)*min(1,t*400)':s=48000:d=1.8`,
    "-f", "lavfi", "-i", "anoisesrc=color=brown:a=0.6:d=0.05:r=48000",
    "-filter_complex", "[1]lowpass=f=900,afade=t=out:d=0.05,volume=0.6[k];[0][k]amix=inputs=2:normalize=0,alimiter=limit=0.95,afade=t=out:st=1.4:d=0.4", name], name));
}
// sub drop: a longer falling sweep
made.sub.push(ff(["-f", "lavfi", "-i", "aevalsrc=exprs='0.9*sin(2*PI*(28*t+70*(1-exp(-1.6*t))/1.6))*exp(-1.1*t)*min(1,t*60)':s=48000:d=2.6",
  "-af", "afade=t=out:st=2.0:d=0.6", "sub-drop-a.wav"], "sub-drop-a.wav"));

// reverse swells: the library's whooshes and risers played backwards, faded in, so they suck into the next hit
const lib = JSON.parse(fs.readFileSync("factory/sfx/library.json", "utf8"));
const srcs = [...(lib.roles.whoosh?.files ?? []).slice(0, 3), ...(lib.roles.swoosh?.files ?? []).slice(0, 2)].filter((f) => fs.existsSync(f));
srcs.forEach((src, i) => {
  const name = `reverse-${i + 1}.wav`;
  made.reverse.push(ff(["-i", src, "-af", "aresample=48000,areverse,afade=t=in:d=0.35,highpass=f=120", name], name));
});

// room tone + air: filtered noise with a very slow drift, 30 s, looped by the mixer
made.ambience.push(ff(["-f", "lavfi", "-i", "anoisesrc=color=brown:a=0.5:d=30:r=48000", "-f", "lavfi", "-i", "anoisesrc=color=pink:a=0.25:d=30:r=48000:seed=7",
  "-filter_complex", "[0]highpass=f=50,lowpass=f=420[a];[1]highpass=f=900,lowpass=f=5200,volume='0.55+0.25*sin(2*PI*t/11)':eval=frame[b];[a][b]amix=inputs=2:normalize=0,afade=t=in:d=0.5,afade=t=out:st=29.5:d=0.5", "room-tone-a.wav"], "room-tone-a.wav"));
made.ambience.push(ff(["-f", "lavfi", "-i", "anoisesrc=color=pink:a=0.5:d=30:r=48000:seed=3",
  "-af", "highpass=f=1800,lowpass=f=9000,volume='0.6+0.35*sin(2*PI*t/7)*sin(2*PI*t/13)':eval=frame,afade=t=in:d=0.5,afade=t=out:st=29.5:d=0.5", "air-a.wav"], "air-a.wav"));

lib.roles.sub = { peakDb: -7, note: "sub-bass hit under the biggest moments (synthesised)", files: made.sub };
lib.roles.reverse = { peakDb: -12, note: "reversed swell that peaks on the next hit (made from the whooshes)", files: made.reverse };
lib.roles.ambience = { peakDb: -34, note: "quiet bed under the whole reel; real recordings can be added to this role", files: [...new Set([...(lib.roles.ambience?.files ?? []).filter((f) => !f.startsWith(OUT) && fs.existsSync(f)), ...made.ambience])] };
fs.writeFileSync("factory/sfx/library.json", JSON.stringify(lib, null, 2));
console.log(`made ${Object.values(made).flat().length} sounds in ${OUT}: ${Object.entries(made).map(([k, v]) => `${k} ${v.length}`).join(", ")}`);
