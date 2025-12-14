import fetch from "node-fetch";

/* ======================================================
   CONFIG
====================================================== */
const TEXT_API = "https://text.pollinations.ai/openai";
const IMAGE_API = "https://image.pollinations.ai/prompt/";
const MAX_IMAGE_SIZE_MB = 5;
const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;

/* ======================================================
   HELPER: BASE64 SIZE CHECK
====================================================== */
function getBase64Size(base64) {
  const padding = (base64.match(/=/g) || []).length;
  return (base64.length * 3) / 4 - padding;
}

/* ======================================================
   SERVERLESS HANDLER
====================================================== */
export default async function handler(req, res) {
  // --------------------------------------------------
  // CORS
  // --------------------------------------------------
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Only POST allowed" });
  }

  try {
    const { imageBase64 } = req.body || {};

    if (!imageBase64) {
      return res.status(400).json({ error: "imageBase64 is required" });
    }

    // --------------------------------------------------
    // STRIP DATA URL IF PRESENT
    // --------------------------------------------------
    const cleanBase64 = imageBase64.replace(
      /^data:image\/\w+;base64,/,
      ""
    );

    // --------------------------------------------------
    // SIZE VALIDATION (MAX 5MB)
    // --------------------------------------------------
    const imageSize = getBase64Size(cleanBase64);

    if (imageSize > MAX_IMAGE_SIZE_BYTES) {
      return res.status(413).json({
        error: "Image too large",
        maxSizeMB: MAX_IMAGE_SIZE_MB,
        receivedMB: (imageSize / 1024 / 1024).toFixed(2),
      });
    }

    /* ======================================================
       1. IMAGE → PROMPT GENERATION
    ====================================================== */
    const textPayload = {
      model: "openai",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `
Analyze the uploaded image and write a detailed image generation prompt.

STRICT REQUIREMENTS:
- Preserve the same person identity and facial structure
- Preserve skin tone, hairstyle, beard, mustache
- Do NOT beautify or exaggerate
- Do NOT make the person younger

STYLE REQUIREMENTS:
- Clean cartoon illustration
- Flat colors, soft shading
- 2D digital character
- Modern game avatar style

COMPOSITION:
- Front-facing portrait
- Neutral expression
- Black background
- Head and upper torso

OUTPUT FORMAT:
Return ONLY a single concise prompt.
              `.trim(),
            },
            {
              type: "image_url",
              image_url: {
                url: `data:image/png;base64,${cleanBase64}`,
              },
            },
          ],
        },
      ],
      max_tokens: 300,
    };

    const textResponse = await fetch(TEXT_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(textPayload),
    });

    if (!textResponse.ok) {
      throw new Error("Text API failed");
    }

    const textJson = await textResponse.json();
    const basePrompt = textJson.choices[0].message.content;

    /* ======================================================
       2. FINAL IMAGE PROMPT
    ====================================================== */
    const finalPrompt =
      basePrompt +
      ", game avatar style, clean cartoon, flat shading, " +
      "same face shape, same beard and mustache, black background";

    const encodedPrompt = encodeURIComponent(finalPrompt);

    const imageUrl =
      `${IMAGE_API}${encodedPrompt}` +
      "?width=512&height=512" +
      "&seed=200" +
      "&nologo=true" +
      "&enhance=true" +
      "&negative_prompt=" +
      encodeURIComponent(
        "realistic,photo,photorealistic,3d,skin texture,pores,blur"
      );

    /* ======================================================
       RESPONSE
    ====================================================== */
    return res.status(200).json({
      success: true,
      imageSizeMB: (imageSize / 1024 / 1024).toFixed(2),
      imageUrl,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: "Internal Server Error",
      message: err.message,
    });
  }
}
