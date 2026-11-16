<?php
var_dump(OPENSSL_VERSION_TEXT);
$key = openssl_pkey_new(["private_key_type" => OPENSSL_KEYTYPE_RSA, "private_key_bits" => 2048, "config" => false]);
if (!$key) echo "RSA failed: " . openssl_error_string() . PHP_EOL;
else echo "RSA OK" . PHP_EOL;

$key2 = openssl_pkey_new(["private_key_type" => OPENSSL_KEYTYPE_EC, "curve_name" => "prime256v1"]);
if (!$key2) echo "EC failed: " . openssl_error_string() . PHP_EOL;
else echo "EC OK" . PHP_EOL;

$dir = "config/jwt";
if (!is_dir($dir)) mkdir($dir, 0777, true);
if ($key) {
    openssl_pkey_export($key, $pem, "local-test-passphrase");
    file_put_contents($dir . "/private.pem", $pem);
    file_put_contents($dir . "/public.pem", openssl_pkey_get_details($key)["key"]);
    echo "RSA jwt keys written" . PHP_EOL;
}
