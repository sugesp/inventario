using System.Security.Claims;
using Application.Contract;
using Application.DTO.ItemInventariado;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace API.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public class ItensInventariadosController : ControllerBase
{
    private readonly IItemInventariadoService _service;

    public ItensInventariadosController(IItemInventariadoService service)
    {
        _service = service;
    }

    [Authorize(Roles = "Administrador,Inventario,ControleInterno,PainelTV")]
    [HttpGet]
    public async Task<ActionResult<IEnumerable<ItemInventariadoDto>>> GetAll(CancellationToken cancellationToken)
    {
        return Ok(await _service.GetAllAsync(
            GetUsuarioId(),
            User.IsInRole("Administrador") || User.IsInRole("ControleInterno") || User.IsInRole("PainelTV"),
            cancellationToken
        ));
    }

    [Authorize(Roles = "Administrador,Inventario,ControleInterno")]
    [HttpGet("excluidos")]
    public async Task<ActionResult<IEnumerable<ItemInventariadoDto>>> GetDeleted(CancellationToken cancellationToken)
    {
        return Ok(await _service.GetDeletedAsync(
            GetUsuarioId(),
            User.IsInRole("Administrador") || User.IsInRole("ControleInterno"),
            cancellationToken
        ));
    }

    [Authorize(Roles = "Administrador,Inventario,ControleInterno")]
    [HttpGet("movimentacoes-local")]
    public async Task<ActionResult<IEnumerable<ItemInventariadoMovimentacaoLocalDto>>> GetLocalMovements(
        CancellationToken cancellationToken
    )
    {
        return Ok(await _service.GetLocalMovementsAsync(
            GetUsuarioId(),
            User.IsInRole("Administrador") || User.IsInRole("ControleInterno"),
            cancellationToken
        ));
    }

    [Authorize(Roles = "Administrador,Inventario,ControleInterno")]
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ItemInventariadoDto>> GetById(Guid id, CancellationToken cancellationToken)
    {
        var entity = await _service.GetByIdAsync(id, cancellationToken);
        return entity is null ? NotFound() : Ok(entity);
    }

    [Authorize(Roles = "Administrador,Inventario,ControleInterno")]
    [HttpGet("inconsistencias")]
    public async Task<ActionResult<IEnumerable<InconsistenciaInventarioDto>>> GetInconsistencias(CancellationToken cancellationToken)
    {
        return Ok(await _service.GetInconsistenciasAsync(
            GetUsuarioId(),
            User.IsInRole("Administrador") || User.IsInRole("ControleInterno"),
            cancellationToken
        ));
    }

    [Authorize(Roles = "Administrador,Inventario,ControleInterno,GTI.Tecnico")]
    [HttpGet("consulta-publica/{tombamento}")]
    public async Task<ActionResult<ConsultaPublicaBemDto>> ConsultarResumoPublico(string tombamento, CancellationToken cancellationToken)
    {
        try
        {
            var resumo = await _service.ConsultarResumoPublicoAsync(tombamento, cancellationToken);
            return resumo is null ? NotFound() : Ok(resumo);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status502BadGateway, new { message = "Não foi possível consultar a base pública do tombamento." });
        }
    }

    [Authorize(Roles = "Administrador,ControleInterno")]
    [HttpGet("consulta-tombamento/{tombamento}")]
    public async Task<ActionResult<ConsultaTombamentoDto>> ConsultarTombamento(string tombamento, CancellationToken cancellationToken)
    {
        try
        {
            return Ok(await _service.ConsultarTombamentoAsync(tombamento, cancellationToken));
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [Authorize(Roles = "Administrador,Inventario")]
    [HttpGet("locais/{localId:guid}/tombamentos/{tombamento}/existe")]
    public async Task<ActionResult<object>> ExisteTombamentoNoLocal(
        Guid localId,
        string tombamento,
        CancellationToken cancellationToken
    )
    {
        var existe = await _service.ExisteTombamentoNoLocalAsync(tombamento, localId, cancellationToken);
        return Ok(new { existe });
    }

    [Authorize(Roles = "Administrador,Inventario,ControleInterno")]
    [HttpGet("{id:guid}/fotos/{fotoId:guid}")]
    public async Task<IActionResult> GetFoto(Guid id, Guid fotoId, CancellationToken cancellationToken)
    {
        var foto = await _service.GetFotoAsync(id, fotoId, cancellationToken);
        if (foto is null)
        {
            return NotFound();
        }

        return File(foto.Value.Stream, foto.Value.ContentType, foto.Value.FileName);
    }

    [Authorize(Roles = "Administrador,Inventario")]
    [HttpPatch("{id:guid}/lancamento-eestado")]
    [HttpPost("{id:guid}/lancamento-eestado")]
    public async Task<ActionResult<ItemInventariadoDto>> MarcarLancamentoEEstado(
        Guid id,
        [FromBody] ItemInventariadoLancamentoEEstadoDto dto,
        CancellationToken cancellationToken
    )
    {
        try
        {
            var updated = await _service.MarcarLancamentoEEstadoAsync(
                id,
                dto.Lancado,
                GetUsuarioId(),
                dto.Justificativa,
                User.IsInRole("Administrador"),
                cancellationToken,
                dto.Impedido
            );
            return updated is null ? NotFound() : Ok(updated);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new { message = "O status deste item foi alterado. Atualize a listagem e tente novamente." });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [Authorize(Roles = "Administrador,Inventario")]
    [HttpPost]
    [RequestSizeLimit(50_000_000)]
    public async Task<ActionResult<ItemInventariadoDto>> Create(
        [FromForm] ItemInventariadoFormDto dto,
        CancellationToken cancellationToken
    )
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return ValidationProblem(ModelState);
            }

            var usuarioAutenticadoId = GetUsuarioId();
            var form = await Request.ReadFormAsync(cancellationToken);
            var created = await _service.CreateAsync(dto, form.Files, usuarioAutenticadoId, User.IsInRole("Administrador"), cancellationToken);
            return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception)
        {
            return StatusCode(
                StatusCodes.Status500InternalServerError,
                new { message = "Não foi possível concluir a operação." }
            );
        }
    }

    [Authorize(Roles = "Administrador,Inventario")]
    [HttpPost("{id:guid}/mover-local")]
    public async Task<ActionResult<ItemInventariadoDto>> MoveToLocal(
        Guid id,
        [FromBody] ItemInventariadoMoverLocalDto dto,
        CancellationToken cancellationToken
    )
    {
        try
        {
            var updated = await _service.MoveToLocalAsync(
                id,
                dto,
                GetUsuarioId(),
                User.IsInRole("Administrador"),
                cancellationToken
            );
            return updated is null ? NotFound() : Ok(updated);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [Authorize(Roles = "Administrador,Inventario")]
    [HttpPut("{id:guid}")]
    [HttpPost("{id:guid}/update")]
    [RequestSizeLimit(50_000_000)]
    public async Task<ActionResult<ItemInventariadoDto>> Update(
        Guid id,
        [FromForm] ItemInventariadoFormDto dto,
        CancellationToken cancellationToken
    )
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return ValidationProblem(ModelState);
            }

            var form = await Request.ReadFormAsync(cancellationToken);
            var updated = await _service.UpdateAsync(
                id,
                dto,
                form.Files,
                User.IsInRole("Administrador"),
                cancellationToken
            );
            return updated is null ? NotFound() : Ok(updated);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception)
        {
            return StatusCode(
                StatusCodes.Status500InternalServerError,
                new { message = "Não foi possível concluir a operação." }
            );
        }
    }

    [Authorize(Roles = "Administrador")]
    [HttpDelete("{id:guid}")]
    [HttpPost("{id:guid}/excluir")]
    public async Task<IActionResult> Delete(
        Guid id,
        [FromBody] ItemInventariadoJustificativaDto dto,
        CancellationToken cancellationToken
    )
    {
        try
        {
            var deleted = await _service.DeleteAsync(
                id,
                dto.Justificativa,
                GetUsuarioId(),
                User.IsInRole("Administrador"),
                cancellationToken
            );
            return deleted ? NoContent() : NotFound();
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    private Guid GetUsuarioId()
    {
        var value = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(value, out var usuarioId))
        {
            throw new InvalidOperationException("Usuário autenticado inválido.");
        }

        return usuarioId;
    }
}
