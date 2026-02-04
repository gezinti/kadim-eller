<?php
// gallery_data.php
// Scans the gallery_images directory and returns a JSON list of files.
// Handles .jpg, .jpeg, .png, .webp extensions.

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *'); // Allow CORS if needed during dev

$directory = '../assets/gallery_images';
$allowed_extensions = ['jpg', 'jpeg', 'png', 'webp'];
$images = [];

if (is_dir($directory)) {
    $files = scandir($directory);
    foreach ($files as $file) {
        $path_parts = pathinfo($file);
        if (isset($path_parts['extension'])) {
            $ext = strtolower($path_parts['extension']);
            if (in_array($ext, $allowed_extensions)) {
                $full_path = $directory . '/' . $file;
                $public_path = 'assets/gallery_images/' . $file;
                
                // Get Dimensions
                $dims = @getimagesize($full_path);
                
                if ($dims) {
                    $width = $dims[0];
                    $height = $dims[1];
                    $ratio = $width / $height;
                    
                    $type = 'square';
                    if ($ratio > 1.25) $type = 'wide';
                    if ($ratio < 0.8) $type = 'tall';
                    
                    $images[] = [
                        'src' => $public_path,
                        'w' => $width,
                        'h' => $height,
                        'type' => $type
                    ];
                } else {
                    // Fallback if read fails but file exists
                    $images[] = [
                        'src' => $public_path,
                        'w' => 0,
                        'h' => 0,
                        'type' => 'square' // Default
                    ];
                }
            }
        }
    }
}

// Return the result
echo json_encode($images);
?>
