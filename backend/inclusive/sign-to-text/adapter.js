import { SignRecognition } from "./sign-recognition.js";

export function startSignRecognition(camera, stream, { status, publish }) {
  let active = true;
  const isCurrent = () => active && camera.srcObject === stream;
  const recognizer = new SignRecognition({
    camera,
    status(message) {
      if (isCurrent()) status(message);
    },
    publish(text) {
      if (isCurrent()) publish(text);
    },
  });
  recognizer.setCamera(true);

  return () => {
    active = false;
    recognizer.close();
  };
}
