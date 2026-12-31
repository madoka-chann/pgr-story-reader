import { aiVoice, setAiVoice } from "./readerLevels";
import type { ReaderSound, useSceneAudio } from "./useSceneAudio";

export type Mix = Pick<ReturnType<typeof useSceneAudio>,"music"|"effects"|"track"|"muted"|"toggleScore"|"toggleEffects"|"toggleMute"|"preset">;

/** 总开关和 AI 配音开关。 */
export function soundSwitches(sound: ReaderSound, audio: Mix) {
  const soundOn = !audio.muted && !!(audio.track || audio.music || audio.effects);
  const aiVoiceOn = soundOn && (audio.track === "mixed" || audio.track === "voice");

  function toggleSound() {
    if (soundOn) {
      sound.setMusic(false);
      sound.setEffects(false);
      audio.preset(undefined, true);
    } else {
      sound.setMusic(true);
      sound.setEffects(true);
      audio.preset(aiVoice() ? "mixed" : "original", false);
    }
  }

  function toggleAiVoice() {
    setAiVoice(!aiVoiceOn);
    audio.preset(aiVoiceOn ? "original" : "mixed", false);
  }

  return { soundOn, aiVoiceOn, toggleSound, toggleAiVoice };
}
