// script for PoseCam Web with advanced features: overlay management, scaling, flipping,
// watermark, sharing, and scene analysis via PoseNet.

// Default built-in overlay templates (9:16 ratio)
const defaultOverlays = [
  { src: "poses/pose1.png", name: "Khung mặc định 1", builtin: true },
  { src: "poses/pose2.png", name: "Khung mặc định 2", builtin: true },
  { src: "poses/pose3.png", name: "Khung mặc định 3", builtin: true }
];

// State variables for overlays and settings
let overlayList = [];
let selectedOverlayIndex = 0;
let scale = 1;
let flipHoriz = false;
let opacity = 0.5;

let currentStream = null;
let useFrontCamera = false;
let posenetModel = null;

// DOM elements
const video = document.getElementById("camera");
const poseOverlay = document.getElementById("poseOverlay");
const canvas = document.getElementById("snapshot");
const statusEl = document.getElementById("status");

const prevPoseBtn = document.getElementById("prevPoseBtn");
const nextPoseBtn = document.getElementById("nextPoseBtn");
const poseLabel = document.getElementById("poseLabel");

const poseUploadInput = document.getElementById("poseUpload");
const overlayListEl = document.getElementById("overlayList");
const scaleRange = document.getElementById("scaleRange");
const flipBtn = document.getElementById("flipBtn");
const opacityRange = document.getElementById("opacityRange");
const watermarkInput = document.getElementById("watermarkText");
const captureBtn = document.getElementById("captureBtn");
const downloadBtn = document.getElementById("downloadBtn");
const shareBtn = document.getElementById("shareBtn");
const switchCameraBtn = document.getElementById("switchCameraBtn");
const analyzeBtn = document.getElementById("analyzeBtn");
const poseSuggestion = document.getElementById("poseSuggestion");

// Start the camera with either front or back camera
async function startCamera() {
  try {
    if (currentStream) {
      currentStream.getTracks().forEach((t) => t.stop());
    }
    const constraints = {
      video: {
        facingMode: useFrontCamera ? "user" : "environment",
      },
      audio: false,
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    currentStream = stream;
    video.srcObject = stream;
    statusEl.textContent = "Camera đã mở – hãy tạo dáng theo khung.";
  } catch (error) {
    console.error("Không mở được camera:", error);
    statusEl.textContent =
      "Không mở được camera. Hãy kiểm tra quyền truy cập (HTTPS / quyền camera).";
  }
}

// Load the PoseNet model for scene analysis
async function loadPoseNet() {
  try {
    posenetModel = await posenet.load();
  } catch (err) {
    console.error("Lỗi tải PoseNet", err);
  }
}

// Load saved state from localStorage or set defaults
function loadState() {
  const savedList = localStorage.getItem("overlayList");
  if (savedList) {
    try {
      overlayList = JSON.parse(savedList);
    } catch (e) {
      overlayList = [];
    }
  }
  // Ensure default overlays are present at the start
  if (!overlayList || overlayList.length === 0) {
    overlayList = [...defaultOverlays];
  } else {
    // Add missing default overlays if user cleared them accidentally
    defaultOverlays.forEach((def, idx) => {
      if (!overlayList.find((o) => o.src === def.src)) {
        overlayList.splice(idx, 0, def);
      }
    });
  }
  selectedOverlayIndex = parseInt(localStorage.getItem("selectedOverlayIndex") || "0");
  if (isNaN(selectedOverlayIndex) || selectedOverlayIndex < 0 || selectedOverlayIndex >= overlayList.length) {
    selectedOverlayIndex = 0;
  }
  scale = parseFloat(localStorage.getItem("overlayScale")) || 1;
  flipHoriz = localStorage.getItem("overlayFlip") === "true";
  opacity = parseFloat(localStorage.getItem("overlayOpacity")) || 0.5;
}

// Save current state to localStorage
function saveState() {
  localStorage.setItem("overlayList", JSON.stringify(overlayList));
  localStorage.setItem("selectedOverlayIndex", selectedOverlayIndex.toString());
  localStorage.setItem("overlayScale", scale.toString());
  localStorage.setItem("overlayFlip", flipHoriz.toString());
  localStorage.setItem("overlayOpacity", opacity.toString());
}

// Update overlay element styles based on scale, flip, and opacity
function updateOverlayStyles() {
  poseOverlay.style.opacity = opacity.toString();
  const finalScaleX = flipHoriz ? -scale : scale;
  poseOverlay.style.transform = `scaleX(${finalScaleX}) scaleY(${scale})`;
}

// Render thumbnails list for overlays
function updateOverlayListUI() {
  overlayListEl.innerHTML = "";
  overlayList.forEach((overlay, index) => {
    const item = document.createElement("div");
    item.className = "overlay-item" + (index === selectedOverlayIndex ? " selected" : "");
    const img = document.createElement("img");
    img.src = overlay.src;
    img.className = "overlay-thumb";
    img.title = overlay.name;
    img.addEventListener("click", () => {
      selectedOverlayIndex = index;
      selectOverlay();
      saveState();
    });
    item.appendChild(img);
    if (!overlay.builtin) {
      const removeBtn = document.createElement("button");
      removeBtn.className = "remove-thumb";
      removeBtn.textContent = "✖";
      removeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        removeOverlay(index);
      });
      item.appendChild(removeBtn);
    }
    overlayListEl.appendChild(item);
  });
}

// Set current overlay by index and update UI
function selectOverlay() {
  const overlay = overlayList[selectedOverlayIndex];
  poseOverlay.src = overlay.src;
  poseLabel.textContent = overlay.name;
  updateOverlayStyles();
  updateOverlayListUI();
}

// Remove an overlay if it is not built-in
function removeOverlay(index) {
  if (overlayList[index].builtin) return;
  overlayList.splice(index, 1);
  if (selectedOverlayIndex >= overlayList.length) {
    selectedOverlayIndex = overlayList.length - 1;
  }
  selectOverlay();
  saveState();
}

// Handle image upload: crop to 9:16 ratio and add to overlay list
function handleUpload(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  img.onload = () => {
    const targetRatio = 9 / 16;
    const imgRatio = img.width / img.height;
    let sx, sy, sw, sh;
    if (imgRatio > targetRatio) {
      // crop width
      sh = img.height;
      sw = sh * targetRatio;
      sx = (img.width - sw) / 2;
      sy = 0;
    } else {
      // crop height
      sw = img.width;
      sh = sw / targetRatio;
      sx = 0;
      sy = (img.height - sh) / 2;
    }
    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const ctx = cropCanvas.getContext("2d");
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const dataUrl = cropCanvas.toDataURL("image/png");
    const customCount = overlayList.filter((o) => !o.builtin).length + 1;
    const name = `Khung tùy chỉnh ${customCount}`;
    overlayList.push({ src: dataUrl, name: name, builtin: false });
    selectedOverlayIndex = overlayList.length - 1;
    selectOverlay();
    saveState();
    URL.revokeObjectURL(url);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    statusEl.textContent = "Không tải được hình ảnh.";
  };
}

// Capture a photo with overlay, scale/flip, and watermark
async function capturePhoto() {
  if (!currentStream) {
    statusEl.textContent = "Chưa có camera. Vui lòng cho phép truy cập camera.";
    return;
  }
  const videoTrack = currentStream.getVideoTracks()[0];
  const settings = videoTrack.getSettings();
  const width = settings.width || video.videoWidth || 720;
  const height = settings.height || video.videoHeight || 1280;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  // Draw video frame
  ctx.drawImage(video, 0, 0, width, height);
  // Draw overlay with transformations
  const overlayImg = new Image();
  overlayImg.src = overlayList[selectedOverlayIndex].src;
  overlayImg.onload = () => {
    ctx.save();
    ctx.globalAlpha = opacity;
    // translate to center and apply scale and flip
    ctx.translate(width / 2, height / 2);
    const scaleX = flipHoriz ? -scale : scale;
    ctx.scale(scaleX, scale);
    ctx.drawImage(overlayImg, -width / 2, -height / 2, width, height);
    ctx.restore();
    // Draw watermark if provided
    const text = watermarkInput && watermarkInput.value ? watermarkInput.value.trim() : "";
    if (text) {
      ctx.save();
      const fontSize = Math.round(height * 0.035);
      ctx.font = `${fontSize}px sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      const yPos = height - fontSize * 1.5;
      ctx.strokeText(text, width / 2, yPos);
      ctx.fillText(text, width / 2, yPos);
      ctx.restore();
    }
    canvas.classList.remove("hidden");
    statusEl.textContent = "Đã chụp xong! Bạn có thể tải hoặc chia sẻ ảnh.";
    downloadBtn.disabled = false;
    shareBtn.disabled = false;
  };
  overlayImg.onerror = () => {
    statusEl.textContent = "Lỗi tải khung khi chụp. Ảnh vẫn được lưu.";
    canvas.classList.remove("hidden");
    downloadBtn.disabled = false;
    shareBtn.disabled = false;
  };
}

// Download the captured photo
function downloadPhoto() {
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/jpeg", 0.95);
  const time = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  link.download = `posecam-${time}.jpg`;
  link.click();
}

// Share the captured photo using Web Share API
async function sharePhoto() {
  if (!navigator.share) {
    statusEl.textContent = "Trình duyệt không hỗ trợ chia sẻ.";
    return;
  }
  canvas.toBlob(async (blob) => {
    const file = new File([blob], "posecam.jpg", { type: "image/jpeg" });
    try {
      await navigator.share({
        files: [file],
        title: "Ảnh PoseCam",
        text: "Chụp ảnh với PoseCam",
      });
    } catch (err) {
      console.error("Share failed", err);
    }
  }, "image/jpeg", 0.95);
}

// Analyze the scene using PoseNet to suggest poses based on number of people detected
async function analyzeScene() {
  if (!posenetModel) {
    statusEl.textContent = "Đang tải mô hình phân tích... vui lòng thử lại sau.";
    return;
  }
  try {
    const poses = await posenetModel.estimateMultiplePoses(video, {
      flipHorizontal: false,
      maxDetections: 5,
      scoreThreshold: 0.3,
      nmsRadius: 20,
    });
    const count = poses.length;
    let suggestion = "";
    if (count === 0) {
      suggestion = "Không phát hiện người trong khung.";
    } else if (count === 1) {
      const suggestionsSolo = [
        "Nghiêng nhẹ đầu và đặt tay lên cằm.",
        "Khoanh tay nhẹ trước ngực và mỉm cười.",
        "Đặt một tay lên eo và nhìn sang bên.",
      ];
      suggestion = suggestionsSolo[Math.floor(Math.random() * suggestionsSolo.length)];
    } else if (count === 2) {
      const suggestionsCouple = [
        "Nắm tay và nhìn nhau cười.",
        "Một người dựa nhẹ vào vai người kia.",
        "Cả hai xoay người một chút và nhìn vào ống kính.",
      ];
      suggestion = suggestionsCouple[Math.floor(Math.random() * suggestionsCouple.length)];
    } else {
      const suggestionsGroup = [
        "Mỗi người tạo một dáng khác nhau, nhưng cùng hướng về ống kính.",
        "Xếp thành hàng và giơ tay chữ V.",
        "Đứng sát nhau và mỉm cười thật tươi.",
      ];
      suggestion = suggestionsGroup[Math.floor(Math.random() * suggestionsGroup.length)];
    }
    poseSuggestion.textContent = suggestion;
    statusEl.textContent =
      count > 0 ? `Phát hiện ${count} người trong khung.` : "Không phát hiện người.";
  } catch (err) {
    console.error("Error analyzing scene", err);
    statusEl.textContent = "Lỗi phân tích cảnh.";
  }
}

// Initialize application
async function init() {
  loadState();
  // Render initial UI
  updateOverlayListUI();
  selectOverlay();
  // Set control values
  opacityRange.value = opacity;
  scaleRange.value = scale;
  // Disable download/share buttons until a photo is captured
  downloadBtn.disabled = true;
  shareBtn.disabled = true;
  // Register event listeners
  prevPoseBtn.addEventListener("click", () => {
    if (overlayList.length > 0) {
      selectedOverlayIndex =
        selectedOverlayIndex === 0 ? overlayList.length - 1 : selectedOverlayIndex - 1;
      selectOverlay();
      saveState();
    }
  });
  nextPoseBtn.addEventListener("click", () => {
    if (overlayList.length > 0) {
      selectedOverlayIndex = (selectedOverlayIndex + 1) % overlayList.length;
      selectOverlay();
      saveState();
    }
  });
  poseUploadInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
      handleUpload(file);
      // Reset the input value to allow re-upload of the same file if needed
      e.target.value = "";
    }
  });
  scaleRange.addEventListener("input", () => {
    scale = parseFloat(scaleRange.value);
    updateOverlayStyles();
    saveState();
  });
  flipBtn.addEventListener("click", () => {
    flipHoriz = !flipHoriz;
    updateOverlayStyles();
    saveState();
  });
  opacityRange.addEventListener("input", () => {
    opacity = parseFloat(opacityRange.value);
    updateOverlayStyles();
    saveState();
  });
  switchCameraBtn.addEventListener("click", async () => {
    useFrontCamera = !useFrontCamera;
    await startCamera();
  });
  captureBtn.addEventListener("click", capturePhoto);
  downloadBtn.addEventListener("click", downloadPhoto);
  shareBtn.addEventListener("click", sharePhoto);
  analyzeBtn.addEventListener("click", analyzeScene);
  // Initialize camera and models
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    statusEl.textContent =
      "Trình duyệt không hỗ trợ camera (getUserMedia). Hãy dùng Chrome / Edge / Safari mới.";
    return;
  }
  await startCamera();
  await loadPoseNet();
}

// Start application when window loads
window.addEventListener("load", init);