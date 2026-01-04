import { GoogleGenAI } from '@google/genai';
import { HTTP_STATUS, ERROR_CODES } from '../config/constants.js';
import https from 'https';
import http from 'http';

/**
 * Custom error class for Gemini API errors
 */
class GeminiError extends Error {
  constructor(message, statusCode, code, retryable = false) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
    this.name = 'GeminiError';
  }
}

// Initialize Gemini client
let geminiClient = null;

/**
 * Initialize Gemini client (lazy initialization)
 */
const getGeminiClient = () => {
  if (!geminiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    
    if (!apiKey) {
      throw new GeminiError(
        'GEMINI_API_KEY is not configured',
        HTTP_STATUS.INTERNAL_SERVER_ERROR,
        ERROR_CODES.INTERNAL_ERROR,
        false
      );
    }

    geminiClient = new GoogleGenAI({ apiKey });
  }
  
  return geminiClient;
};

/**
 * Download image from URL and convert to base64
 * @param {string} imageUrl - URL of the image
 * @returns {Promise<{data: string, mimeType: string}>} Base64 data and mime type
 */
const downloadImageToBase64 = async (imageUrl) => {
  return new Promise((resolve, reject) => {
    const protocol = imageUrl.startsWith('https') ? https : http;
    
    const request = protocol.get(imageUrl, (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`Failed to download image: HTTP ${response.statusCode}`));
        return;
      }

      const chunks = [];
      const contentType = response.headers['content-type'] || 'image/jpeg';
      
      response.on('data', (chunk) => chunks.push(chunk));
      
      response.on('end', () => {
        const buffer = Buffer.concat(chunks);
        const base64 = buffer.toString('base64');
        resolve({ data: base64, mimeType: contentType });
      });
      
      response.on('error', (error) => {
        reject(error);
      });
    });

    request.on('error', (error) => {
      reject(error);
    });

    request.setTimeout(30000, () => {
      request.destroy();
      reject(new Error('Image download timeout'));
    });
  });
};

/**
 * Retry helper with exponential backoff
 * @param {Function} fn - Async function to retry
 * @param {number} maxRetries - Maximum number of retries
 * @param {number} baseDelay - Base delay in milliseconds
 * @returns {Promise<any>} Result from the function
 */
const retryWithExponentialBackoff = async (fn, maxRetries = 3, baseDelay = 1000) => {
  let lastError;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      
      // Don't retry if error is not retryable
      if (error.retryable === false) {
        throw error;
      }
      
      // Don't retry on last attempt
      if (attempt === maxRetries) {
        break;
      }
      
      // Calculate delay with exponential backoff
      const delay = baseDelay * Math.pow(2, attempt);
      const jitter = Math.random() * 0.3 * delay; // Add 0-30% jitter
      const totalDelay = delay + jitter;
      
      console.log(`Retry attempt ${attempt + 1}/${maxRetries} after ${Math.round(totalDelay)}ms`);
      
      await new Promise(resolve => setTimeout(resolve, totalDelay));
    }
  }
  
  throw lastError;
};

/**
 * Parse Gemini API error and create appropriate GeminiError
 * @param {Error} error - Original error
 * @returns {GeminiError} Parsed error
 */
const parseGeminiError = (error) => {
  const message = error.message || 'Unknown error';
  
  // Rate limit errors (429)
  if (message.includes('429') || message.includes('rate limit') || message.includes('quota')) {
    return new GeminiError(
      'Gemini API rate limit exceeded. Please try again later.',
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      'RATE_LIMIT_ERROR',
      true // Retryable
    );
  }
  
  // Authentication errors (401, 403)
  if (message.includes('401') || message.includes('403') || message.includes('API key')) {
    return new GeminiError(
      'Invalid Gemini API key',
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      ERROR_CODES.INTERNAL_ERROR,
      false // Not retryable
    );
  }
  
  // Bad request errors (400)
  if (message.includes('400') || message.includes('invalid') || message.includes('bad request')) {
    return new GeminiError(
      'Invalid request to Gemini API',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.VALIDATION_ERROR,
      false // Not retryable
    );
  }
  
  // Server errors (500, 502, 503)
  if (message.includes('500') || message.includes('502') || message.includes('503') || message.includes('server error')) {
    return new GeminiError(
      'Gemini API server error. Please try again.',
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      ERROR_CODES.INTERNAL_ERROR,
      true // Retryable
    );
  }
  
  // Network/timeout errors
  if (message.includes('timeout') || message.includes('network') || message.includes('ECONNRESET')) {
    return new GeminiError(
      'Network error connecting to Gemini API',
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      ERROR_CODES.INTERNAL_ERROR,
      true // Retryable
    );
  }
  
  // Default error
  return new GeminiError(
    `Gemini API error: ${message}`,
    HTTP_STATUS.INTERNAL_SERVER_ERROR,
    ERROR_CODES.INTERNAL_ERROR,
    true // Default to retryable for unknown errors
  );
};

/**
 * Generate try-on image using Gemini API
 * @param {string} avatarUrl - URL of user's avatar/body photo
 * @param {string} productImageUrl - URL of product image
 * @param {Object} bodyInfo - Body information { height_cm, weight_kg }
 * @returns {Promise<{imageBytes: string, mimeType: string}>} Generated image data
 */
export const generateTryOnImage = async (avatarUrl, productImageUrl, bodyInfo = {}) => {
  try {
    // Validate inputs
    if (!avatarUrl || !productImageUrl) {
      throw new GeminiError(
        'Avatar URL and product image URL are required',
        HTTP_STATUS.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
        false
      );
    }

    console.log('Downloading images...');
    
    // Download images with retry
    const [avatarData, productData] = await retryWithExponentialBackoff(
      async () => {
        const [avatar, product] = await Promise.all([
          downloadImageToBase64(avatarUrl),
          downloadImageToBase64(productImageUrl),
        ]);
        return [avatar, product];
      },
      2, // Max 2 retries for downloads
      500 // 500ms base delay
    );

    console.log('Images downloaded successfully');
    
    // Initialize Gemini client
    const client = getGeminiClient();
    
    // Build prompt with body info context
    let prompt = 'Generate a realistic virtual try-on image showing the person wearing this product.';
    
    if (bodyInfo.height_cm || bodyInfo.weight_kg) {
      prompt += ' Person details:';
      if (bodyInfo.height_cm) prompt += ` height ${bodyInfo.height_cm}cm`;
      if (bodyInfo.weight_kg) prompt += ` weight ${bodyInfo.weight_kg}kg`;
      prompt += '.';
    }
    
    prompt += ' Ensure the product fits naturally on the person and maintains realistic proportions.';

    console.log('Generating try-on image with Gemini API...');
    
    // Prepare image objects for the API
    const personImageObj = avatarData.data; // Base64 string
    const productImageObj = productData.data; // Base64 string

    // Generate try-on image with retry
    const response = await retryWithExponentialBackoff(
      async () => {
        try {
          // Try using recontextImage for virtual try-on (Method 1 - Specialized)
          // Note: This feature may not be available in all regions/accounts
          return await client.models.recontextImage({
            model: 'virtual-try-on-preview-08-04',
            source: {
              personImage: personImageObj,
              productImages: [productImageObj],
            },
            config: {
              numberOfImages: 1,
              includeRaiReason: true,
            },
          });
        } catch (error) {
          console.log('Virtual try-on model not available, trying alternative method...');
          console.error('Original error:', error.message);
          
          // Fallback to generateContent with multimodal prompt (Method 2 - General)
          return await client.models.generateContent({
            model: 'gemini-2.0-flash-exp',
            contents: prompt + ' Use the person image and product image provided.',
            config: {
              responseModalities: ['IMAGE'],
              imageConfig: {
                aspectRatio: '3:4', // Portrait aspect ratio for body photos
              },
            },
          });
        }
      },
      3, // Max 3 retries
      2000 // 2s base delay
    );

    // Extract image from response
    let imageBytes = null;
    let mimeType = 'image/jpeg';

    // Handle response from recontextImage
    if (response?.generatedImages?.[0]?.image?.imageBytes) {
      imageBytes = response.generatedImages[0].image.imageBytes;
    }
    // Handle response from generateContent
    else if (response?.candidates?.[0]?.content?.parts) {
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData?.data) {
          imageBytes = part.inlineData.data;
          mimeType = part.inlineData.mimeType || mimeType;
          break;
        }
      }
    }

    if (!imageBytes) {
      throw new GeminiError(
        'No image generated from Gemini API',
        HTTP_STATUS.INTERNAL_SERVER_ERROR,
        ERROR_CODES.INTERNAL_ERROR,
        false
      );
    }

    console.log('Try-on image generated successfully');

    return {
      imageBytes,
      mimeType,
    };
  } catch (error) {
    console.error('Error generating try-on image:', error);
    
    // If it's already a GeminiError, throw it
    if (error instanceof GeminiError) {
      throw error;
    }
    
    // Parse and throw appropriate error
    throw parseGeminiError(error);
  }
};

/**
 * Validate if user has required data for try-on
 * @param {Object} profile - User profile object
 * @returns {Object} Validation result { valid: boolean, missingFields: string[] }
 */
export const validateUserForTryOn = (profile) => {
  const missingFields = [];
  
  if (!profile.body_photo_url) {
    missingFields.push('body_photo_url');
  }
  
  // Optional: Height and weight are nice to have but not required
  // Uncomment if you want to make them required
  // if (!profile.height_cm) missingFields.push('height_cm');
  // if (!profile.weight_kg) missingFields.push('weight_kg');
  
  return {
    valid: missingFields.length === 0,
    missingFields,
  };
};
