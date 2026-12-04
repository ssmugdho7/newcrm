<?php

namespace App\Enums;

enum LeadSource: string
{
    case Referral = 'referral';
    case Website = 'website';
    case Phone = 'phone';
    case Other = 'other';
}
