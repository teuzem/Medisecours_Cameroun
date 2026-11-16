<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Décodeur CBOR minimal (RFC 8949) couvrant les attestationObjects WebAuthn :
 * entiers, chaînes texte et binaires, tableaux, maps, tags et simples valeurs.
 * Les longueurs indéfinies ne sont pas utilisées par les authenticateurs
 * classiques ; elles sont rejetées explicitement.
 */
final class CborDecoder
{
    private int $offset = 0;

    private function __construct(private readonly string $data)
    {
    }

    public static function decode(string $data): mixed
    {
        $decoder = new self($data);
        $value = $decoder->decodeItem();
        if ($decoder->offset !== strlen($data)) {
            throw new \RuntimeException('Données CBOR trailing non attendues.');
        }

        return $value;
    }

    private function readByte(): int
    {
        if ($this->offset >= strlen($this->data)) {
            throw new \RuntimeException('Données CBOR tronquées.');
        }

        return ord($this->data[$this->offset++]);
    }

    private function readBytes(int $length): string
    {
        if ($length < 0 || $this->offset + $length > strlen($this->data)) {
            throw new \RuntimeException('Données CBOR tronquées.');
        }
        $chunk = substr($this->data, $this->offset, $length);
        $this->offset += $length;

        return $chunk;
    }

    private function readUnsigned(int $additional): int
    {
        if ($additional < 24) {
            return $additional;
        }
        if ($additional === 24) {
            return $this->readByte();
        }
        if ($additional === 25) {
            return unpack('n', $this->readBytes(2))[1];
        }
        if ($additional === 26) {
            return unpack('N', $this->readBytes(4))[1];
        }
        if ($additional === 27) {
            $parts = unpack('N2', $this->readBytes(8));
            $high = $parts[1];
            $low = $parts[2];
            if ($high > 0x1FFFFF) {
                throw new \RuntimeException('Entier CBOR trop grand.');
            }

            return ($high << 32) | $low;
        }
        throw new \RuntimeException('Argument CBOR non supporté.');
    }

    private function decodeItem(): mixed
    {
        $initial = $this->readByte();
        $major = $initial >> 5;
        $additional = $initial & 0x1F;

        switch ($major) {
            case 0:
                return $this->readUnsigned($additional);
            case 1:
                return -1 - $this->readUnsigned($additional);
            case 2:
                return $this->readBytes($this->readUnsigned($additional));
            case 3:
                return $this->readBytes($this->readUnsigned($additional));
            case 4:
                $length = $this->readUnsigned($additional);
                $items = [];
                for ($i = 0; $i < $length; $i++) {
                    $items[] = $this->decodeItem();
                }

                return $items;
            case 5:
                $length = $this->readUnsigned($additional);
                $map = [];
                for ($i = 0; $i < $length; $i++) {
                    $key = $this->decodeItem();
                    $value = $this->decodeItem();
                    $map[$this->mapKey($key)] = $value;
                }

                return $map;
            case 6:
                $this->readUnsigned($additional);

                return $this->decodeItem();
            case 7:
                return $this->simpleValue($additional);
            default:
                throw new \RuntimeException('Type CBOR majeur inconnu : ' . $major);
        }
    }

    private function mapKey(mixed $key): string
    {
        if (is_int($key)) {
            return (string) $key;
        }
        if (is_string($key)) {
            return $key;
        }

        return var_export($key, true);
    }

    private function simpleValue(int $additional): mixed
    {
        return match ($additional) {
            20 => false,
            21 => true,
            22 => null,
            23 => null,
            25 => $this->readHalfFloat(),
            26 => unpack('f', $this->readBytes(4))[1],
            27 => unpack('d', $this->readBytes(8))[1],
            default => null,
        };
    }

    private function readHalfFloat(): float
    {
        $bits = unpack('n', $this->readBytes(2))[1];
        $sign = ($bits & 0x8000) ? -1.0 : 1.0;
        $exponent = ($bits >> 10) & 0x1F;
        $mantissa = $bits & 0x03FF;
        if ($exponent === 0) {
            return $sign * $mantissa * 2 ** -24;
        }
        if ($exponent === 0x1F) {
            return $sign * ($mantissa ? NAN : INF);
        }

        return $sign * (1024 + $mantissa) * 2 ** ($exponent - 25);
    }
}
