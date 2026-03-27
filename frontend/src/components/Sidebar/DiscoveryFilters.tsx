import { Box, MenuItem, Select, Typography, TextField, FormControl } from '@mui/material';
import { useAppStore } from '../../store/useAppStore';

export const DiscoveryFilters = () => {
    const { marketCap, setMarketCap, minPrice, maxPrice, setPriceRange } = useAppStore();

    return (
        <Box sx={{ px: 1, py: 2 }}>
            <FormControl fullWidth size="small" sx={{ mb: 2 }}>
                <Typography variant="subtitle2" fontWeight={600} gutterBottom>Market Cap</Typography>
                <Select
                    value={marketCap}
                    onChange={(e) => setMarketCap(e.target.value)}
                    sx={{ borderRadius: 2 }}
                >
                    <MenuItem value="Any">Any</MenuItem>
                    <MenuItem value="Large Cap (>₹20k Cr)">Large Cap (&gt;₹20k Cr)</MenuItem>
                    <MenuItem value="Mid Cap (₹5k-20k Cr)">Mid Cap (₹5k-20k Cr)</MenuItem>
                    <MenuItem value="Small Cap (<₹5k Cr)">Small Cap (&lt;₹5k Cr)</MenuItem>
                </Select>
            </FormControl>

            <Box sx={{ display: 'flex', gap: 1 }}>
                <Box>
                    <Typography variant="subtitle2" fontWeight={600} gutterBottom>Min ₹</Typography>
                    <TextField
                        type="number"
                        size="small"
                        value={minPrice}
                        onChange={(e) => setPriceRange(Number(e.target.value), maxPrice)}
                        InputProps={{ sx: { borderRadius: 2 } }}
                    />
                </Box>
                <Box>
                    <Typography variant="subtitle2" fontWeight={600} gutterBottom>Max ₹</Typography>
                    <TextField
                        type="number"
                        size="small"
                        value={maxPrice}
                        onChange={(e) => setPriceRange(minPrice, Number(e.target.value))}
                        InputProps={{ sx: { borderRadius: 2 } }}
                    />
                </Box>
            </Box>
        </Box>
    );
};
