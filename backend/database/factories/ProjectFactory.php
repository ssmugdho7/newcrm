<?php

namespace Database\Factories;

use App\Models\CustomerAccount;
use App\Models\Project;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Project> */
class ProjectFactory extends Factory
{
    public function definition(): array
    {
        return [
            'name' => fake()->sentence(4),
            'status' => 'planning',
            'summary' => fake()->sentence(),
            'customer_account_id' => CustomerAccount::factory(),
        ];
    }
}
