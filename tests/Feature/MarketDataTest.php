<?php

namespace Tests\Feature;

use Tests\TestCase;

class MarketDataTest extends TestCase
{
    public function test_ping_endpoint_returns_ok(): void
    {
        $response = $this->getJson('/api/v1/ping');

        $response->assertStatus(200)
                 ->assertJson(['status' => 'ok']);
    }

    public function test_get_stock_quotes_empty_symbols(): void
    {
        $response = $this->getJson('/api/v1/market/stocks?symbols=');

        $response->assertStatus(200)
                 ->assertJson([
                     'success' => true,
                     'quotes' => []
                 ]);
    }

    public function test_get_stock_quotes_with_bond_etf_suffix_and_force_refresh(): void
    {
        $response = $this->getJson('/api/v1/market/stocks?symbols=00679B&force=1');

        $response->assertStatus(200)
                 ->assertJson(['success' => true]);

        $data = $response->json();
        $this->assertArrayHasKey('quotes', $data);
        $this->assertArrayHasKey('00679B', $data['quotes']);
        $this->assertGreaterThan(0, (float) $data['quotes']['00679B']['price']);
        $this->assertSame('TWD', $data['quotes']['00679B']['currency']);
    }

    public function test_search_stocks_fuzzy_lookup(): void
    {
        $response = $this->getJson('/api/v1/market/stocks/search?q=2330');

        $response->assertStatus(200)
                 ->assertJson(['success' => true]);

        $items = $response->json('items');
        $this->assertIsArray($items);
        $this->assertNotEmpty($items);

        $hasTsmc = collect($items)->contains(function ($item) {
            return ($item['ticker'] ?? '') === '2330';
        });
        $this->assertTrue($hasTsmc);
    }

    public function test_get_fx_rates_endpoint(): void
    {
        $response = $this->getJson('/api/v1/market/fx?force=1');

        $response->assertStatus(200)
                 ->assertJson(['success' => true]);

        $this->assertGreaterThan(0, (float) $response->json('rates.USD.rateToTwd'));
    }
}
