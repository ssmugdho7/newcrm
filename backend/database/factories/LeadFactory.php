<?php

namespace Database\Factories;

use App\Enums\UserRole;
use App\Models\Lead;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Lead> */
class LeadFactory extends Factory
{
    public function definition(): array
    {
        return [
            'name' => fake()->name(),
            'email' => fake()->safeEmail(),
            'phone' => null,
            'source' => 'website',
            'status' => 'new',
            'created_by' => User::factory()->state(['role' => UserRole::Staff]),
        ];
    }
}
