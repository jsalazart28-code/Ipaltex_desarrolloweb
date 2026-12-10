import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Data } from '../../core/data';
@Component({selector:'app-inventario',imports:[FormsModule],templateUrl:'./inventario.html',styleUrl:'./inventario.css'})
export class Inventario {
  data = inject(Data);
  location = '';
  productFilter = 0;
  get stocks() {
    return this.data.stock.filter(s => (!this.location || s.location === this.location) && (!this.productFilter || s.productId === this.productFilter));
  }
  name(id: number) { return this.data.products.find(p => p.id === id)?.name || '—'; }
}
