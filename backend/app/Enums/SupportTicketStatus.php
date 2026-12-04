<?php

namespace App\Enums;

enum SupportTicketStatus: string
{
    case Open = 'open';
    case AwaitingCustomer = 'awaiting_customer';
    case Closed = 'closed';
}
