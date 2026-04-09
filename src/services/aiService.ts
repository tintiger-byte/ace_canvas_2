export async function getAIFeedback(description: string, artworkContext: string) {
  try {
    const response = await fetch('/api/ai/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description, artworkContext }),
    });
    const data = await response.json();
    return data.feedback || "훌륭한 감상입니다!";
  } catch (error) {
    console.error("AI Feedback Error:", error);
    return "감상을 잘 적어주셨습니다!";
  }
}

export async function generateArtworkImage(description: string) {
  try {
    const response = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description }),
    });
    const data = await response.json();
    return data.imageUrl;
  } catch (error) {
    console.error("Image Generation Error:", error);
    return null;
  }
}

export async function performOCR(imageBase64: string) {
  try {
    const response = await fetch('/api/ai/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64 }),
    });
    const data = await response.json();
    return data.text;
  } catch (error) {
    console.error("OCR Error:", error);
    return "";
  }
}

export async function uploadAndOptimize(file: File) {
  const formData = new FormData();
  formData.append('image', file);
  try {
    const response = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });
    const data = await response.json();
    return data.url;
  } catch (error) {
    console.error("Upload Error:", error);
    return null;
  }
}
