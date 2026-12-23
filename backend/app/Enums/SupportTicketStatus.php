<?php

namespace App\Enums;

enum SupportTicketStatus: string
{
    case Open = 'open';
    case InProgress = 'in_progress';
    /** The team answered and waits for the customer. */
    case AwaitingCustomer = 'awaiting_customer';
    case OnHold = 'on_hold';
    case Closed = 'closed';

    public function label(): string
    {
        return match ($this) {
            self::Open => 'Open',
            self::InProgress => 'In progress',
            self::AwaitingCustomer => 'Answered',
            self::OnHold => 'On hold',
            self::Closed => 'Closed',
        };
    }
}
