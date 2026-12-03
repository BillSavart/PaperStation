"use strict";

const clipDuration = 4;
const motionPresets = {
  arm: { label: "抬起右手", description: "保留步態和節奏，只在中段抬起右手。" },
  stride: { label: "加大步幅", description: "保留步頻，拉大前後腳的距離。" },
  crouch: { label: "降低重心", description: "中段屈膝降低骨盆，維持走路的節奏。" },
};

const tau = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function smoothRamp(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function getMotionPose(seconds, preset) {
  const time = ((seconds % clipDuration) + clipDuration) % clipDuration;
  const part = time / clipDuration;
  const stride = time / 2;
  const wave = Math.sin(tau * stride);
  const editWindow = smoothRamp((part - 0.12) / 0.14) * smoothRamp((0.89 - part) / 0.17);
  const armLift = preset === "arm" ? editWindow : 0;
  const crouch = preset === "crouch" ? 0.22 * editWindow : 0;
  const stepLength = preset === "stride" ? 0.47 : 0.30;
  const pelvisY = 0.90 + 0.022 * Math.cos(2 * tau * stride) - crouch;
  const lean = 0.055 + 0.15 * crouch;
  const pose = {
    pelvis: [0, pelvisY, 0],
    spine: [0.018 * wave, pelvisY + 0.20, lean * 0.40],
    chest: [0.026 * wave, pelvisY + 0.45, lean],
    neck: [0.022 * wave, pelvisY + 0.53, lean + 0.015],
    head: [0.018 * wave, pelvisY + 0.655, lean + 0.021],
  };

  for (const side of ["left", "right"]) {
    const sign = side === "right" ? 1 : -1;
    const footPhase = (stride + (side === "right" ? 0.5 : 0)) % 1;
    const swingPhase = clamp((footPhase - 0.60) / 0.40, 0, 1);
    const footZ = footPhase < 0.60
      ? stepLength * (1 - 2 * footPhase / 0.60)
      : stepLength * (2 * smoothRamp(swingPhase) - 1);
    const lift = 0.16 * Math.sin(Math.PI * swingPhase);
    const hipZ = sign * -0.028 * wave;
    const hipX = sign * 0.135;
    const legLength = 0.468;
    const ankleY = 0.072 + lift;
    const dy = pelvisY - ankleY;
    const dz = footZ - hipZ;
    const distance = Math.hypot(dy, dz);
    const direction = Math.atan2(dz, dy);
    const bend = Math.acos(clamp(distance / (2 * legLength), 0, 1));
    pose[side + "Hip"] = [hipX, pelvisY, hipZ];
    pose[side + "Knee"] = [hipX, pelvisY - legLength * Math.cos(direction + bend), hipZ + legLength * Math.sin(direction + bend)];
    pose[side + "Ankle"] = [hipX, ankleY, footZ];
    pose[side + "Toe"] = [hipX, 0.025 + lift, footZ + 0.135];

    const raise = side === "right" ? armLift : 0;
    const shoulder = [pose.chest[0] + sign * 0.224, pelvisY + 0.445, lean + sign * 0.047 * wave];
    const armSwing = sign * -0.44 * wave * (1 - raise);
    const upperAngle = 0.15 + 1.75 * raise;
    const forearmAngle = 0.16 + 2.28 * raise;
    const elbow = [
      shoulder[0] + sign * 0.30 * Math.sin(upperAngle) * Math.cos(armSwing),
      shoulder[1] - 0.30 * Math.cos(upperAngle) * Math.cos(armSwing),
      shoulder[2] + 0.30 * Math.sin(armSwing),
    ];
    const wristSwing = armSwing + 0.22 * (1 - raise);
    pose[side + "Shoulder"] = shoulder;
    pose[side + "Elbow"] = elbow;
    pose[side + "Wrist"] = [
      elbow[0] + sign * 0.275 * Math.sin(forearmAngle) * Math.cos(wristSwing),
      elbow[1] - 0.275 * Math.cos(forearmAngle) * Math.cos(wristSwing),
      elbow[2] + 0.275 * Math.sin(wristSwing),
    ];
  }
  return pose;
}

function initializeMotionDemo(onPreset) {
  const canvas = document.querySelector("#motion-canvas");
  const context = canvas.getContext("2d");
  const panel = document.querySelector("#motion-demo");
  const timeInput = document.querySelector("#motion-time");
  const playButton = document.querySelector("#motion-play");
  const clock = document.querySelector("#motion-clock");
  const buttons = [...panel.querySelectorAll("[data-preset]")];
  const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
  const bones = [
    ["pelvis", "spine"], ["spine", "chest"], ["chest", "neck"], ["neck", "head"],
    ...["left", "right"].flatMap(side => [
      ["pelvis", side + "Hip"], [side + "Hip", side + "Knee"],
      [side + "Knee", side + "Ankle"], [side + "Ankle", side + "Toe"],
      ["chest", side + "Shoulder"], [side + "Shoulder", side + "Elbow"], [side + "Elbow", side + "Wrist"],
    ]),
  ];
  let stageWidth = 0;
  let stageHeight = 0;
  let density = 1;
  let current = Number(timeInput.value) / 100;
  let preset = "arm";
  let playing = !motionPreference.matches;
  let visible = true;
  let frame = 0;
  let previousTime = 0;

  function segment(from, to, color, width) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(...from);
    context.lineTo(...to);
    context.stroke();
  }

  function circle(x, y, radius, fill, stroke, width = 1) {
    context.beginPath();
    context.arc(x, y, radius, 0, tau);
    if (fill) {
      context.fillStyle = fill;
      context.fill();
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = width;
      context.stroke();
    }
  }

  function drawFloor(floor) {
    const center = stageWidth / 2;
    const horizon = floor - stageHeight * 0.235;
    context.save();
    context.beginPath();
    context.rect(0, horizon, stageWidth, stageHeight - horizon);
    context.clip();
    for (let column = -9; column <= 9; column += 1) {
      segment(
        [center + column * stageWidth * 0.033, horizon],
        [center + column * stageWidth * 0.117, stageHeight + 30],
        "rgba(150, 177, 172, .16)", 1,
      );
    }
    [0, 0.13, 0.28, 0.47, 0.70, 1].forEach(ratio => {
      const y = horizon + (stageHeight - horizon) * ratio;
      segment([0, y], [stageWidth, y], "rgba(150, 177, 172, .16)", 1);
    });
    context.restore();
    context.setLineDash([3, 5]);
    segment([center, 35], [center, stageHeight - 10], "rgba(187, 204, 222, .19)", 1);
    context.setLineDash([]);
  }

  function pad(x, floor, scale, color) {
    const radius = scale * 0.60;
    const glow = context.createRadialGradient(x, floor + 1, 0, x, floor + 1, radius);
    glow.addColorStop(0, color);
    glow.addColorStop(1, "transparent");
    context.save();
    context.translate(x, floor + 1);
    context.scale(1, 0.27);
    context.translate(-x, -floor - 1);
    context.fillStyle = glow;
    context.fillRect(x - radius, floor - radius, radius * 2, radius * 2);
    context.restore();
    context.beginPath();
    context.ellipse(x, floor + 1, radius * 0.85, radius * 0.20, 0, 0, tau);
    context.strokeStyle = color;
    context.lineWidth = 1;
    context.stroke();
  }

  function renderRig(pose, midpoint, floor, scale, target, opacity = 1) {
    const camera = 0.54;
    const rotated = Object.fromEntries(Object.entries(pose).map(([key, [x, y, z]]) => {
      const depth = Math.cos(camera) * z - Math.sin(camera) * x;
      const horizontal = Math.cos(camera) * x + Math.sin(camera) * z;
      return [key, [midpoint + horizontal * scale, floor - y * scale + depth * scale * 0.19, depth]];
    }));
    const lineColor = target ? "#baf075" : "#a7b9d0";
    const jointColor = target ? "#e0ffb2" : "#d4e0ef";
    const boneSize = clamp(scale * 0.020, 1.7, 3.15);
    const toPoint = key => rotated[key].slice(0, 2);
    const depth = ([from, to]) => rotated[from][2] + rotated[to][2];
    const sorted = [...bones].sort((a, b) => depth(a) - depth(b));
    context.save();
    context.globalAlpha = opacity;
    context.lineCap = "round";
    context.lineJoin = "round";
    if (opacity === 1) {
      context.beginPath();
      ["leftShoulder", "rightShoulder", "rightHip", "leftHip"].forEach((key, index) => {
        if (index === 0) context.moveTo(...toPoint(key));
        else context.lineTo(...toPoint(key));
      });
      context.closePath();
      context.fillStyle = target ? "rgba(190, 248, 111, .105)" : "rgba(160, 180, 206, .10)";
      context.fill();
      context.strokeStyle = target ? "rgba(190, 248, 111, .38)" : "rgba(160, 180, 206, .32)";
      context.lineWidth = 1;
      context.stroke();
    }
    for (const [from, to] of sorted) {
      const isTargetArm = target && preset === "arm" && /right(Elbow|Wrist)/.test(to);
      if (opacity === 1) segment(toPoint(from), toPoint(to), target ? "rgba(124, 226, 57, .18)" : "rgba(137, 171, 213, .15)", boneSize * 3.2);
      segment(toPoint(from), toPoint(to), isTargetArm ? jointColor : lineColor, boneSize);
    }
    Object.keys(rotated).filter(key => key !== "head").forEach(key => {
      const [x, y] = toPoint(key);
      const radius = key === "pelvis" ? boneSize * 1.55 : boneSize * 1.1;
      circle(x, y, radius, opacity === 1 ? "#1a2627" : lineColor, jointColor, boneSize * 0.47);
    });
    const [headX, headY] = toPoint("head");
    const radius = scale * 0.091;
    context.beginPath();
    context.ellipse(headX, headY, radius * 0.81, radius, 0.12, 0, tau);
    context.fillStyle = opacity === 1 ? (target ? "#253322" : "#1f2a35") : "transparent";
    context.fill();
    context.strokeStyle = lineColor;
    context.lineWidth = boneSize * 0.79;
    context.stroke();
    if (opacity === 1) {
      context.beginPath();
      context.ellipse(headX + radius * 0.07, headY, radius * 0.37, radius * 0.9, 0.15, 0, tau);
      context.lineWidth = 0.75;
      context.strokeStyle = target ? "rgba(214, 249, 182, .37)" : "rgba(191, 210, 236, .31)";
      context.stroke();
      segment([headX - radius * 0.77, headY], [headX + radius * 0.78, headY + 1.8], context.strokeStyle, 0.75);
    }
    context.restore();
    return toPoint("rightWrist");
  }

  function draw() {
    if (!context || !stageWidth || !stageHeight) return;
    context.setTransform(density, 0, 0, density, 0, 0);
    context.clearRect(0, 0, stageWidth, stageHeight);
    const floor = stageHeight * 0.91;
    const scale = Math.min((floor - 38) / 1.77, stageWidth * 0.27);
    const sourceX = stageWidth * 0.26;
    const targetX = stageWidth * 0.74;
    drawFloor(floor);
    pad(sourceX, floor, scale, "rgba(150, 180, 216, .24)");
    pad(targetX, floor, scale, "rgba(179, 250, 106, .30)");
    for (const [delay, alpha] of [[0.42, 0.14], [0.23, 0.21]]) {
      renderRig(getMotionPose(current - delay), sourceX - delay * 36, floor, scale, false, alpha);
      renderRig(getMotionPose(current - delay, preset), targetX - delay * 36, floor, scale, true, alpha);
    }
    renderRig(getMotionPose(current), sourceX, floor, scale, false);
    const wrist = renderRig(getMotionPose(current, preset), targetX, floor, scale, true);
    if (preset === "arm") {
      const sourceWrist = getMotionPose(current).rightWrist;
      const resultWrist = getMotionPose(current, preset).rightWrist;
      if (Math.abs(sourceWrist[1] - resultWrist[1]) > 0.14) {
        circle(...wrist, scale * 0.063, null, "rgba(205, 255, 143, .51)");
        circle(...wrist, scale * 0.086, null, "rgba(205, 255, 143, .22)");
      }
    }
  }

  function drawFrame(timestamp) {
    frame = 0;
    if (!playing || !visible || document.hidden) {
      previousTime = 0;
      return;
    }
    if (previousTime) current = (current + Math.min(0.1, (timestamp - previousTime) / 1000)) % clipDuration;
    previousTime = timestamp;
    syncTime();
    draw();
    requestFrame();
  }

  function requestFrame() {
    if (!frame && playing && visible && !document.hidden) frame = requestAnimationFrame(drawFrame);
  }

  function syncTime() {
    timeInput.value = Math.round(current * 100);
    timeInput.style.setProperty("--range-value", current / clipDuration * 100 + "%");
    clock.value = current.toFixed(2) + " / 4.00 s";
  }

  function setPlaying(next) {
    playing = next;
    previousTime = 0;
    playButton.dataset.playing = String(playing);
    playButton.setAttribute("aria-label", playing ? "暫停骨架動畫" : "播放骨架動畫");
    requestFrame();
  }

  function resize() {
    const bound = canvas.getBoundingClientRect();
    stageWidth = bound.width;
    stageHeight = bound.height;
    density = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(stageWidth * density);
    canvas.height = Math.round(stageHeight * density);
    draw();
  }

  playButton.addEventListener("click", () => setPlaying(!playing));
  timeInput.addEventListener("input", () => {
    setPlaying(false);
    current = Number(timeInput.value) / 100;
    syncTime();
    draw();
  });
  buttons.forEach(button => {
    button.addEventListener("click", () => {
      preset = button.dataset.preset;
      const selection = motionPresets[preset];
      buttons.forEach(choice => choice.setAttribute("aria-pressed", String(choice === button)));
      panel.querySelector("#motion-instruction").textContent = selection.description;
      canvas.setAttribute("aria-label", "兩個同步行走的骨架。" + selection.description);
      if (!playing) {
        current = 1.7;
        syncTime();
      }
      draw();
      onPreset(preset);
    });
  });
  motionPreference.addEventListener("change", event => setPlaying(!event.matches));
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    previousTime = 0;
    requestFrame();
  });
  visibility.observe(canvas);
  document.addEventListener("visibilitychange", requestFrame);
  syncTime();
  setPlaying(playing);
}
