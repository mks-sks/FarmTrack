document.querySelector('.land-form').addEventListener('submit', function(e) {
  e.preventDefault();
  const landName = document.querySelector('#landName').value.trim();
  const area = document.querySelector('#area').value.trim();
  const soilType = document.querySelector('#soilType').value;
  const crop = document.querySelector('#crop').value.trim();
  const land = { landName, area, soilType, crop};
  let lands = JSON.parse(localStorage.getItem('lands') || '[]');
  lands.push(land);
  localStorage.setItem('lands', JSON.stringify(lands));
  this.reset();
  renderLands();
});

const display = document.getElementById('landsDisplay');

function renderLands() {
  const lands = JSON.parse(localStorage.getItem('lands') || '[]');
  display.innerHTML = lands.length
    ? lands.map((land, index) => `
        <div class="land-card">
          <h3>${land.landName || 'Unnamed Land'}</h3>

          <p><strong>Area:</strong> ${land.area || '—'} hectares</p>
          <p><strong>Soil Type:</strong> ${land.soilType || '—'}</p>
          <p><strong>Crop:</strong> ${land.crop || '—'}</p>

          <button class="delete-button" onclick="deleteLand(${index})">Delete
          </button>
        </div>
      `).join('')
    : '<p>No lands saved yet.</p>';
}

function deleteLand(index) {
  const lands = JSON.parse(localStorage.getItem('lands') || '[]');
  lands.splice(index, 1);
  localStorage.setItem('lands', JSON.stringify(lands));
  renderLands();
}

renderLands();

const cropSelect = document.querySelector('#crop');
const otherCrop = document.querySelector('#otherCrop');

cropSelect.addEventListener('change', function () {
    if (this.value === 'Other') {
        otherCrop.style.display = 'block';
        otherCrop.required = true;
    } else {
        otherCrop.style.display = 'none';
        otherCrop.required = false;
        otherCrop.value = '';
    }
});


