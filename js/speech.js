// 發音：用瀏覽器內建的 Web Speech API（免費、可離線）
//
// 用法：speak('over-the-counter');

let englishVoice = null;

// 挑一個美式英文語音；Android Chrome 通常有 Google 的語音，聽起來最自然
function pickVoice() {
  const voices = speechSynthesis.getVoices();
  // 有些 Android 會寫成 en_US，統一換成 en-US 再比對
  const isUS = (v) => v.lang.replace('_', '-') === 'en-US';
  englishVoice =
    voices.find((v) => isUS(v) && v.name.includes('Google')) ||
    voices.find(isUS) ||
    voices.find((v) => v.lang.startsWith('en')) ||
    null;
}

const supported = 'speechSynthesis' in window;
if (supported) {
  pickVoice();
  // 語音清單常常是非同步載入，載好時再挑一次
  speechSynthesis.addEventListener('voiceschanged', pickVoice);
}

// 念出一段英文。rate：語速，1 是正常，0.9 稍慢比較好聽清楚
export function speak(text, rate = 0.9) {
  if (!supported) return false;
  speechSynthesis.cancel(); // 先停掉還在念的，避免排隊
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  if (englishVoice) utterance.voice = englishVoice;
  utterance.rate = rate;
  speechSynthesis.speak(utterance);
  return true;
}
