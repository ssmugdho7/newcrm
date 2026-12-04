<?php

namespace Database\Factories;

use App\Models\CustomerAccount;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<CustomerAccount> */
class CustomerAccountFactory extends Factory
{
    public function definition(): array
    {
        return ['name' => fake()->company()];
    }
}
