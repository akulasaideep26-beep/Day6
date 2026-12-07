const moves = {
  rock: { hand: "✊", beats: "scissors" },
  paper: { hand: "✋", beats: "rock" },
  scissors: { hand: "✌️", beats: "paper" }
};

const playerHand = document.querySelector("#player-hand");
const computerHand = document.querySelector("#computer-hand");
const result = document.querySelector("#result");
const playerScoreDisplay = document.querySelector("#player-score");
const computerScoreDisplay = document.querySelector("#computer-score");
const choiceButtons = document.querySelectorAll(".choice");
const resetButton = document.querySelector("#reset-button");
const cameraButton = document.querySelector("#camera-button");
const cameraVideo = document.querySelector("#camera-video");
const cameraPanel = document.querySelector(".camera-panel");
const cameraHelp = document.querySelector("#camera-help");
const detectedHand = document.querySelector("#detected-hand");
const detectedMove = document.querySelector("#detected-move");

const gestureThreshold = 8;
const handGoneThreshold = 12;
let playerScore = 0;
let computerScore = 0;
let roundTimeout;
let handLandmarker;
let cameraStream;
let animationFrameId;
let lastVideoTime = -1;
let stableMove;
let stableMoveFrames = 0;
let handGoneFrames = 0;
let gestureArmed = true;
let roundInProgress = false;
let isStartingCamera = false;

function setDetectedMove(move, message) {
  detectedHand.textContent = move ? moves[move].hand : "👋";
  detectedMove.textContent = message || (move ? move[0].toUpperCase() + move.slice(1) : "Show a gesture");
}

function playRound(playerMove) {
  if (roundInProgress || !moves[playerMove]) return;

  roundInProgress = true;
  gestureArmed = false;
  choiceButtons.forEach((button) => { button.disabled = true; });
  result.className = "result";
  result.textContent = "Rock... paper... scissors...";
  playerHand.classList.remove("reveal");
  computerHand.classList.remove("reveal");
  playerHand.classList.add("shake");
  computerHand.classList.add("shake");

  roundTimeout = window.setTimeout(() => {
    const options = Object.keys(moves);
    const computerMove = options[Math.floor(Math.random() * options.length)];

    playerHand.classList.remove("shake");
    computerHand.classList.remove("shake");
    playerHand.textContent = moves[playerMove].hand;
    computerHand.textContent = moves[computerMove].hand;
    playerHand.classList.add("reveal");
    computerHand.classList.add("reveal");

    if (playerMove === computerMove) {
      result.textContent = "It's a draw!";
      result.classList.add("draw");
    } else if (moves[playerMove].beats === computerMove) {
      playerScore += 1;
      result.textContent = "You win this round!";
      result.classList.add("win");
    } else {
      computerScore += 1;
      result.textContent = "Bot wins this round!";
      result.classList.add("lose");
    }

    playerScoreDisplay.textContent = playerScore;
    computerScoreDisplay.textContent = computerScore;
    choiceButtons.forEach((button) => { button.disabled = false; });
    roundInProgress = false;
    if (cameraStream) setDetectedMove(null, "Move hand away to play again");
  }, 600);
}

function classifyGesture(landmarks) {
  const fingerIsUp = (tip, joint) => landmarks[tip].y < landmarks[joint].y - 0.02;
  const indexUp = fingerIsUp(8, 6);
  const middleUp = fingerIsUp(12, 10);
  const ringUp = fingerIsUp(16, 14);
  const pinkyUp = fingerIsUp(20, 18);
  const raisedFingers = [indexUp, middleUp, ringUp, pinkyUp].filter(Boolean).length;

  if (raisedFingers === 0) return "rock";
  if (raisedFingers === 4) return "paper";
  if (indexUp && middleUp && !ringUp && !pinkyUp) return "scissors";
  return null;
}

function processVideo() {
  if (!handLandmarker || cameraVideo.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    animationFrameId = window.requestAnimationFrame(processVideo);
    return;
  }

  if (cameraVideo.currentTime !== lastVideoTime) {
    lastVideoTime = cameraVideo.currentTime;
    const detections = handLandmarker.detectForVideo(cameraVideo, performance.now());
    const landmarks = detections.landmarks[0];

    if (!landmarks) {
      stableMove = null;
      stableMoveFrames = 0;
      handGoneFrames += 1;
      if (handGoneFrames >= handGoneThreshold) {
        gestureArmed = true;
        if (!roundInProgress) setDetectedMove(null, "Show a gesture");
      }
    } else {
      handGoneFrames = 0;
      const move = classifyGesture(landmarks);

      if (!move) {
        stableMove = null;
        stableMoveFrames = 0;
        if (!roundInProgress) setDetectedMove(null, "Try rock, paper, or scissors");
      } else {
        setDetectedMove(move, roundInProgress ? "Playing..." : undefined);
        if (move === stableMove) {
          stableMoveFrames += 1;
        } else {
          stableMove = move;
          stableMoveFrames = 1;
        }

        if (stableMoveFrames >= gestureThreshold && gestureArmed && !roundInProgress) {
          playRound(move);
        } else if (stableMoveFrames >= gestureThreshold && !gestureArmed && !roundInProgress) {
          setDetectedMove(move, "Move hand away to play again");
        }
      }
    }
  }

  animationFrameId = window.requestAnimationFrame(processVideo);
}

function cameraErrorMessage(error) {
  if (error.name === "NotAllowedError" || error.name === "SecurityError") {
    return "Camera permission was denied. Allow access in your browser and try again.";
  }
  if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
    return "No camera was found. Connect a camera and try again.";
  }
  if (error.name === "NotReadableError" || error.name === "TrackStartError") {
    return "The camera is busy in another app. Close that app and try again.";
  }
  return `Could not start the camera: ${error.message || "Unknown error"}`;
}

async function startCamera() {
  if (isStartingCamera) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    cameraHelp.textContent = "Camera access requires HTTPS or localhost. Open this game from a local web server.";
    setDetectedMove(null, "Secure connection required");
    return;
  }

  isStartingCamera = true;
  cameraButton.disabled = true;
  cameraButton.textContent = "LOADING CAMERA...";
  cameraHelp.textContent = "Loading the hand detector and requesting camera access...";

  try {
    const vision = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
    const fileset = await vision.FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );
    const modelOptions = {
      baseOptions: {
        modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
        delegate: "GPU"
      },
      runningMode: "VIDEO",
      numHands: 1
    };

    try {
      handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, modelOptions);
    } catch (gpuError) {
      console.warn("GPU hand detection unavailable; retrying with CPU.", gpuError);
      modelOptions.baseOptions.delegate = "CPU";
      handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, modelOptions);
    }

    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
    });
    cameraVideo.srcObject = cameraStream;
    await cameraVideo.play();

    cameraPanel.classList.add("active");
    cameraButton.textContent = "STOP CAMERA";
    cameraHelp.textContent = "Face your palm toward the camera and hold a gesture steady. Move out of frame between rounds.";
    setDetectedMove(null, "Show a gesture");
    stableMove = null;
    stableMoveFrames = 0;
    handGoneFrames = 0;
    gestureArmed = true;
    lastVideoTime = -1;
    animationFrameId = window.requestAnimationFrame(processVideo);
  } catch (error) {
    console.error("Unable to start gesture camera.", error);
    if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
    cameraVideo.srcObject = null;
    if (handLandmarker) handLandmarker.close();
    handLandmarker = null;
    cameraPanel.classList.remove("active");
    cameraButton.textContent = "START CAMERA";
    cameraHelp.textContent = cameraErrorMessage(error);
    setDetectedMove(null, "Camera unavailable");
  } finally {
    isStartingCamera = false;
    cameraButton.disabled = false;
  }
}

function stopCamera() {
  window.cancelAnimationFrame(animationFrameId);
  if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop());
  if (handLandmarker) handLandmarker.close();
  cameraStream = null;
  handLandmarker = null;
  cameraVideo.srcObject = null;
  cameraPanel.classList.remove("active");
  cameraButton.textContent = "START CAMERA";
  cameraHelp.textContent = "Allow camera access, then hold up rock, paper, or scissors.";
  setDetectedMove(null, "Camera off");
}

choiceButtons.forEach((button) => {
  button.addEventListener("click", () => playRound(button.dataset.move));
});

cameraButton.addEventListener("click", () => {
  if (cameraStream) {
    stopCamera();
  } else {
    startCamera();
  }
});

resetButton.addEventListener("click", () => {
  window.clearTimeout(roundTimeout);
  playerScore = 0;
  computerScore = 0;
  roundInProgress = false;
  gestureArmed = !cameraStream;
  playerScoreDisplay.textContent = "0";
  computerScoreDisplay.textContent = "0";
  playerHand.textContent = "✊";
  computerHand.textContent = "✊";
  playerHand.classList.remove("shake", "reveal");
  computerHand.classList.remove("shake", "reveal");
  result.className = "result";
  result.textContent = "Make your move!";
  choiceButtons.forEach((button) => { button.disabled = false; });
  if (cameraStream) setDetectedMove(null, "Move hand away to play again");
});
