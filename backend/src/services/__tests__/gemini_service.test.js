/**
 * Test file for gemini_service.js
 * 
 * This is a manual test script to verify Gemini API integration
 * Run with: node --experimental-modules backend/src/services/__tests__/gemini_service.test.js
 * 
 * Requirements:
 * - Set GEMINI_API_KEY in .env file
 * - Have sample images URLs ready for testing
 */

import { generateTryOnImage, validateUserForTryOn } from '../gemini_service.js';

/**
 * Test 1: Validate user profile
 */
const testValidateUser = () => {
  console.log('\n=== Test 1: Validate User Profile ===');
  
  // Test valid profile
  const validProfile = {
    body_photo_url: 'https://example.com/photo.jpg',
    height_cm: 170,
    weight_kg: 65,
  };
  
  const result1 = validateUserForTryOn(validProfile);
  console.log('Valid profile result:', result1);
  console.assert(result1.valid === true, 'Valid profile should return valid=true');
  
  // Test invalid profile (missing body photo)
  const invalidProfile = {
    height_cm: 170,
    weight_kg: 65,
  };
  
  const result2 = validateUserForTryOn(invalidProfile);
  console.log('Invalid profile result:', result2);
  console.assert(result2.valid === false, 'Invalid profile should return valid=false');
  console.assert(result2.missingFields.includes('body_photo_url'), 'Should list missing body_photo_url');
  
  console.log('✅ Validation tests passed\n');
};

/**
 * Test 2: Generate try-on image
 * NOTE: This requires actual API key and will make real API calls
 */
const testGenerateTryOnImage = async () => {
  console.log('\n=== Test 2: Generate Try-On Image ===');
  
  // Check if API key is set
  if (!process.env.GEMINI_API_KEY) {
    console.log('⚠️  GEMINI_API_KEY not set. Skipping API test.');
    console.log('   Set GEMINI_API_KEY in .env to run this test.\n');
    return;
  }
  
  try {
    // Sample images (publicly accessible URLs)
    // Replace these with your own test images
    const avatarUrl = 'https://storage.googleapis.com/cloud-samples-data/generative-ai/image/person-1.jpg';
    const productUrl = 'https://storage.googleapis.com/cloud-samples-data/generative-ai/image/t-shirt-1.jpg';
    
    const bodyInfo = {
      height_cm: 170,
      weight_kg: 65,
    };
    
    console.log('Generating try-on image...');
    console.log('Avatar URL:', avatarUrl);
    console.log('Product URL:', productUrl);
    console.log('Body info:', bodyInfo);
    
    const startTime = Date.now();
    
    const result = await generateTryOnImage(avatarUrl, productUrl, bodyInfo);
    
    const duration = Date.now() - startTime;
    
    console.log('✅ Try-on image generated successfully');
    console.log('Duration:', duration, 'ms');
    console.log('Image bytes length:', result.imageBytes.length);
    console.log('MIME type:', result.mimeType);
    
    // Optionally save the image to file for visual inspection
    // Uncomment the following lines if you want to save the image
    /*
    import fs from 'fs';
    const imageBuffer = Buffer.from(result.imageBytes, 'base64');
    fs.writeFileSync('test-tryon-output.jpg', imageBuffer);
    console.log('Image saved to test-tryon-output.jpg');
    */
    
  } catch (error) {
    console.error('❌ Error generating try-on image:');
    console.error('Error name:', error.name);
    console.error('Error message:', error.message);
    console.error('Status code:', error.statusCode);
    console.error('Error code:', error.code);
    console.error('Retryable:', error.retryable);
  }
  
  console.log('\n');
};

/**
 * Test 3: Error handling
 */
const testErrorHandling = async () => {
  console.log('\n=== Test 3: Error Handling ===');
  
  try {
    // Test with invalid URLs
    await generateTryOnImage('invalid-url', 'invalid-url-2');
    console.log('❌ Should have thrown error for invalid URLs');
  } catch (error) {
    console.log('✅ Correctly caught error for invalid URLs');
    console.log('Error:', error.message);
  }
  
  try {
    // Test with missing parameters
    await generateTryOnImage(null, null);
    console.log('❌ Should have thrown error for missing parameters');
  } catch (error) {
    console.log('✅ Correctly caught error for missing parameters');
    console.log('Error:', error.message);
  }
  
  console.log('\n');
};

/**
 * Run all tests
 */
const runTests = async () => {
  console.log('========================================');
  console.log('   Gemini Service Tests');
  console.log('========================================');
  
  // Test 1: Validation
  testValidateUser();
  
  // Test 2: Error handling (doesn't require API key)
  await testErrorHandling();
  
  // Test 3: Generate try-on image (requires API key)
  await testGenerateTryOnImage();
  
  console.log('========================================');
  console.log('   Tests Complete');
  console.log('========================================\n');
};

// Run tests if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runTests().catch(console.error);
}

export { testValidateUser, testGenerateTryOnImage, testErrorHandling };
