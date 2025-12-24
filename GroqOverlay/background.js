// !!! CONFIGURATION !!!
// 1. Get a Free Groq Key: https://console.groq.com/keys
const GROQ_API_KEY = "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"; 

// 2. Keep your OCR Key (It was working)
const OCR_SPACE_KEY = "K87133939688957"; 

// 3. (Optional) Backup Gemini Key
const GEMINI_API_KEY = "AIzaSyDQeA4lCOQb71FaeD5mKbTbhfp2Wa1A2zg"; 

// --- MODELS ---
// NEW: Llama 3.1 is the current active model (Replacing the retired Llama 3)
const GROQ_MODEL = "llama-3.1-8b-instant"; 

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "SOLVE_SCREENSHOT") {
    
    // 1. Capture Screen
    chrome.tabs.captureVisibleTab(null, { format: "jpeg", quality: 60 }, async (dataUrl) => {
      if (chrome.runtime.lastError || !dataUrl) {
        chrome.tabs.sendMessage(sender.tab.id, { action: "SHOW_ERROR", text: "Screenshot failed." });
        return;
      }

      try {
        // 2. OCR (Image -> Text)
        chrome.tabs.sendMessage(sender.tab.id, { action: "UPDATE_STATUS", text: "Reading text..." });
        const ocrText = await performOCR(dataUrl);
        
        if (!ocrText || ocrText.length < 5) throw new Error("No text found. Try holding the mouse longer.");

        // 3. Solve using Groq (Primary Engine)
        chrome.tabs.sendMessage(sender.tab.id, { action: "UPDATE_STATUS", text: "Solving (Groq 3.1)..." });
        
        try {
            const answer = await solveWithGroq(ocrText);
            chrome.tabs.sendMessage(sender.tab.id, { action: "SHOW_RESULT", text: answer });
        } catch (groqError) {
            console.warn("Groq failed, trying Gemini backup...", groqError);
            chrome.tabs.sendMessage(sender.tab.id, { action: "UPDATE_STATUS", text: "Groq failed. Trying Gemini..." });
            
            // 4. Fallback to Gemini if Groq fails
            const geminiAnswer = await solveWithGemini(ocrText);
            chrome.tabs.sendMessage(sender.tab.id, { action: "SHOW_RESULT", text: geminiAnswer });
        }

      } catch (error) {
        console.error(error);
        chrome.tabs.sendMessage(sender.tab.id, { action: "SHOW_ERROR", text: error.message });
      }
    });
  }
});

// --- HELPER FUNCTIONS ---

async function performOCR(base64Image) {
  const formData = new FormData();
  formData.append("base64Image", base64Image);
  formData.append("apikey", OCR_SPACE_KEY);
  formData.append("language", "eng");
  formData.append("isOverlayRequired", "false");
  formData.append("OCREngine", "2"); // Optimized for Math/Numbers

  const response = await fetch("https://api.ocr.space/parse/image", { method: "POST", body: formData });
  const data = await response.json();
  
  if (data.IsErroredOnProcessing) throw new Error("OCR Error: " + data.ErrorMessage[0]);
  return data.ParsedResults?.[0]?.ParsedText || "";
}

async function solveWithGroq(questionText) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${GROQ_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      messages: [{
        role: "user",
        content: `You are a physics exam solver. \n\nQUESTION:\n${questionText}\n\nTASK:\n1. Identify the question.\n2. Calculate the answer.\n3. Format:\nFINAL ANSWER: [Option] [Value]\nEXPLANATION: [1 sentence]`
      }],
      model: GROQ_MODEL,
      temperature: 0.2
    })
  });

  const data = await response.json();

  if (data.error) throw new Error(data.error.message);
  return data.choices[0].message.content;
}

async function solveWithGemini(questionText) {
  // Using the standard stable model
  const model = "gemini-1.5-flash"; 
  
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: `Solve this MCQ:\n${questionText}\n\nFormat:\nFINAL ANSWER: [Option]\nEXPLANATION: [Short logic]` }]
        }]
      })
    }
  );

  const data = await response.json();
  if (data.error) throw new Error(data.error.message);
  return data.candidates[0].content.parts[0].text;
}