# Gemini Service - Virtual Try-On Integration

## Overview

The Gemini service integrates Google's Gemini API to provide virtual try-on functionality. This service generates realistic images of users wearing products using AI-powered image generation.

## Features

- Virtual try-on image generation using Gemini AI
- Automatic retry with exponential backoff for transient errors
- Comprehensive error handling (rate limits, quota, network issues)
- Support for multiple generation methods (specialized virtual try-on model + fallback)
- Image download and processing from URLs
- Body information context for better results

## Setup

### 1. Get API Key

Get your Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey)

### 2. Configure Environment

Add your API key to `.env` file:

```bash
GEMINI_API_KEY=your-gemini-api-key-here
```

### 3. Install Dependencies

The required dependencies are already installed via:

```bash
npm install @google/genai
```

## Usage

### Basic Usage

```javascript
import { generateTryOnImage, validateUserForTryOn } from './services/gemini_service.js';

// Validate user has required data
const profile = {
  body_photo_url: 'https://example.com/user-photo.jpg',
  height_cm: 170,
  weight_kg: 65,
};

const validation = validateUserForTryOn(profile);
if (!validation.valid) {
  console.error('Missing required fields:', validation.missingFields);
  return;
}

// Generate try-on image
try {
  const result = await generateTryOnImage(
    'https://example.com/user-avatar.jpg',
    'https://example.com/product.jpg',
    {
      height_cm: 170,
      weight_kg: 65,
    }
  );
  
  console.log('Success! Image bytes:', result.imageBytes.length);
  console.log('MIME type:', result.mimeType);
  
  // Save to file or upload to storage
  const imageBuffer = Buffer.from(result.imageBytes, 'base64');
  // ... save or upload imageBuffer
} catch (error) {
  console.error('Error:', error.message);
  if (error.retryable) {
    console.log('This error is retryable, you can try again');
  }
}
```

## API Reference

### `generateTryOnImage(avatarUrl, productImageUrl, bodyInfo)`

Generates a virtual try-on image using Gemini API.

**Parameters:**
- `avatarUrl` (string, required): URL of user's avatar/body photo
- `productImageUrl` (string, required): URL of product image
- `bodyInfo` (object, optional): Body information
  - `height_cm` (number): User's height in centimeters
  - `weight_kg` (number): User's weight in kilograms

**Returns:**
Promise resolving to object:
```javascript
{
  imageBytes: string,  // Base64 encoded image data
  mimeType: string     // MIME type (e.g., 'image/jpeg')
}
```

**Throws:**
- `GeminiError`: Custom error with details about the failure
  - `message`: Error description
  - `statusCode`: HTTP status code
  - `code`: Error code (e.g., 'VALIDATION_ERROR', 'RATE_LIMIT_ERROR')
  - `retryable`: Boolean indicating if the operation can be retried

### `validateUserForTryOn(profile)`

Validates if user profile has required data for try-on.

**Parameters:**
- `profile` (object): User profile object
  - `body_photo_url` (string): URL of user's body photo

**Returns:**
```javascript
{
  valid: boolean,           // true if profile is valid
  missingFields: string[]   // Array of missing field names
}
```

## Error Handling

The service handles various error types:

### Retryable Errors
- Rate limit errors (429)
- Server errors (500, 502, 503)
- Network/timeout errors

These errors will be automatically retried with exponential backoff (max 3 retries).

### Non-Retryable Errors
- Invalid API key (401, 403)
- Bad request errors (400)
- Validation errors (missing parameters, invalid URLs)

### Error Codes

- `VALIDATION_ERROR`: Invalid input parameters
- `RATE_LIMIT_ERROR`: API rate limit exceeded
- `INTERNAL_ERROR`: Server or API error

## Testing

Run the test suite:

```bash
# Without API key (tests validation and error handling only)
node src/services/__tests__/gemini_service.test.js

# With API key (includes real API calls)
export GEMINI_API_KEY=your-key-here
node src/services/__tests__/gemini_service.test.js
```

## Implementation Details

### Retry Logic

The service implements exponential backoff for retries:
- Base delay: 2 seconds
- Exponential factor: 2x
- Max retries: 3
- Jitter: 0-30% to prevent thundering herd

### Generation Methods

1. **Primary**: Virtual Try-On model (`virtual-try-on-preview-08-04`)
   - Specialized model for fashion try-on
   - Best quality and fit
   
2. **Fallback**: General image generation model (`gemini-2.0-flash-exp`)
   - Used if specialized model is not available
   - Works with text prompts and images

### Image Processing

- Supports HTTPS and HTTP URLs
- 30-second timeout for downloads
- Automatic MIME type detection
- Base64 encoding for API transmission

## Best Practices

1. **Validate user data** before calling `generateTryOnImage()`
2. **Handle retryable errors** gracefully in your UI
3. **Cache generated images** to avoid redundant API calls
4. **Monitor rate limits** and implement appropriate throttling
5. **Use signed URLs** for private images in Supabase Storage

## Rate Limits

Gemini API has rate limits. Please refer to [Google AI Studio documentation](https://ai.google.dev/pricing) for current limits.

Typical limits:
- Free tier: ~15 requests per minute
- Pay-as-you-go: Higher limits based on quota

## Troubleshooting

### Error: "GEMINI_API_KEY is not configured"
- Ensure `.env` file exists in backend directory
- Check that `GEMINI_API_KEY` is set correctly
- Restart your server after updating `.env`

### Error: "Virtual try-on model not available"
- This is normal - the service will fallback to general model
- Virtual try-on model may not be available in all regions

### Error: "Rate limit exceeded"
- Wait and retry after a few minutes
- Consider upgrading to a paid plan for higher limits
- Implement request throttling in your application

### Error: "Failed to download image"
- Check that image URLs are publicly accessible
- Ensure images are in supported formats (JPEG, PNG)
- Check for CORS issues if images are from external sources

## Security Notes

- Never commit your `.env` file or expose API keys
- Keep API keys server-side only
- Use environment variables for configuration
- Rotate API keys periodically
- Monitor API usage for anomalies

## Next Steps

After setting up Gemini service:
1. Implement try-on repository for database operations
2. Create try-on service for business logic
3. Build try-on controller and API endpoints
4. Integrate with frontend UI

Refer to Sprint 3 tasks for full implementation roadmap.
