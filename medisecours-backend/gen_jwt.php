<?php
$dir = "config/jwt";
if (!is_dir($dir)) mkdir($dir, 0777, true);
$key = openssl_pkey_new(["private_key_type" => OPENSSL_KEYTYPE_RSA, "private_key_bits" => 4096]);
if (!$key) { fwrite(STDERR, "keygen failed: " . openssl_error_string() . PHP_EOL); exit(1); }
openssl_pkey_export($key, $pem, "local-test-passphrase");
file_put_contents($dir . "/private.pem", $pem);
file_put_contents($dir . "/public.pem", openssl_pkey_get_details($key)["key"]);
echo "jwt keys written", PHP_EOL;
