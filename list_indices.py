import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))

from src.data.historic import list_historic_index_names

indices = list_historic_index_names()
print(indices)
