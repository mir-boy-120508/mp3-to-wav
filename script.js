
const fileInput = document.getElementById("fileInput");
const dropZone = document.getElementById("dropZone");
const fileList = document.getElementById("fileList");
const convertButton = document.getElementById("convertButton");
const statusText = document.getElementById("status");

let files = [];

// ELC-02対応仕様
const TARGET_SAMPLE_RATE = 44100;
const TARGET_CHANNELS = 2;
const TARGET_BIT_DEPTH = 16;

function formatSize(bytes) {
  if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(1) + " KB";
  }
  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

function addFiles(selectedFiles) {
  const newFiles = Array.from(selectedFiles).filter(file =>
    file.type === "audio/mpeg" ||
    file.name.toLowerCase().endsWith(".mp3")
  );

  files.push(...newFiles);
  renderFiles();

  if (newFiles.length !== selectedFiles.length) {
    statusText.textContent = "MP3以外のファイルは追加できません。";
  } else {
    statusText.textContent = "";
  }
}

function renderFiles() {
  fileList.innerHTML = "";

  files.forEach((file, index) => {
    const item = document.createElement("div");
    item.className = "file-item";

    const info = document.createElement("div");

    const name = document.createElement("div");
    name.className = "file-name";
    name.textContent = file.name;

    const size = document.createElement("div");
    size.className = "file-info";
    size.textContent = formatSize(file.size);

    info.append(name, size);

    const remove = document.createElement("button");
    remove.textContent = "削除";
    remove.style.border = "0";
    remove.style.background = "transparent";
    remove.style.color = "#86868b";
    remove.style.cursor = "pointer";

    remove.addEventListener("click", () => {
      files.splice(index, 1);
      renderFiles();
    });

    item.append(info, remove);
    fileList.appendChild(item);
  });

  convertButton.disabled = files.length === 0;
}

// 指定した周波数にリサンプリング
function resampleAudio(buffer, targetSampleRate) {
  const duration = buffer.duration;
  const targetLength = Math.ceil(duration * targetSampleRate);

  const offlineContext = new OfflineAudioContext(
    TARGET_CHANNELS,
    targetLength,
    targetSampleRate
  );

  const source = offlineContext.createBufferSource();
  source.buffer = buffer;
  source.connect(offlineContext.destination);
  source.start(0);

  return offlineContext.startRendering();
}

// 16bit PCM WAVに変換
function audioBufferToWav(buffer) {
  const channels = TARGET_CHANNELS;
  const sampleRate = TARGET_SAMPLE_RATE;
  const samples = buffer.length;

  const bytesPerSample = TARGET_BIT_DEPTH / 8;
  const dataSize = samples * channels * bytesPerSample;

  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  function writeString(offset, string) {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  }

  // WAVヘッダー
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");

  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(
    28,
    sampleRate * channels * bytesPerSample,
    true
  );
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, TARGET_BIT_DEPTH, true);

  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  // 音声データ
  const channelData = Array.from(
    { length: channels },
    (_, channel) => buffer.getChannelData(channel)
  );

  let offset = 44;

  for (let i = 0; i < samples; i++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(
        -1,
        Math.min(1, channelData[channel][i])
      );

      const value = sample < 0
        ? sample * 32768
        : sample * 32767;

      view.setInt16(offset, value, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], {
    type: "audio/wav"
  });
}

async function convertFile(file) {
  const audioContext = new AudioContext();

  try {
    const data = await file.arrayBuffer();

    // MP3を読み込む
    const audioBuffer = await audioContext.decodeAudioData(data);

    // 44.1kHz・ステレオに変換
    const resampledBuffer = await resampleAudio(
      audioBuffer,
      TARGET_SAMPLE_RATE
    );

    // WAVを書き出す
    const wavBlob = audioBufferToWav(resampledBuffer);

    const url = URL.createObjectURL(wavBlob);
    const link = document.createElement("a");

    link.href = url;
    link.download =
      file.name.replace(/\.mp3$/i, "") + ".wav";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 60000);

    return true;
  } finally {
    await audioContext.close();
  }
}

// 変換ボタン
convertButton.addEventListener("click", async () => {
  if (!files.length) return;

  convertButton.disabled = true;

  const total = files.length;
  let completed = 0;
  let failed = 0;

  for (const file of files) {
    statusText.textContent =
      `変換中... ${completed + failed + 1} / ${total}`;

    try {
      await convertFile(file);
      completed++;
    } catch (error) {
      console.error(error);
      failed++;
    }
  }

  statusText.textContent =
    `完了：${completed}件 / 失敗：${failed}件`;

  convertButton.disabled = false;
});

// ファイル選択
fileInput.addEventListener("change", event => {
  addFiles(event.target.files);
  fileInput.value = "";
});

// ドラッグ＆ドロップ
["dragenter", "dragover"].forEach(eventName => {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    dropZone.classList.add("dragover");
  });
});

["dragleave", "drop"].forEach(eventName => {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    dropZone.classList.remove("dragover");
  });
});

dropZone.addEventListener("drop", event => {
  addFiles(event.dataTransfer.files);
});
